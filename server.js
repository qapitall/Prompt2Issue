// Prompt2Issue — a tiny zero-dependency HTTP server.
// Serves the static frontend and a small JSON API, and bridges to the Claude
// Code CLI for AI card generation. Run with: node server.js

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { breakdownCard, generateCards, planDay } from "./lib/claude.js";
import {
  addCard,
  addCards,
  catKey,
  DATA_DIR,
  deleteCard,
  deleteProject,
  isValidDate,
  listDates,
  listProjects,
  migrateTitlePrefixes,
  normalizeTags,
  openDay,
  readBoard,
  readSettings,
  renameProject,
  searchCards,
  todayStr,
  updateCard,
  writeSettings,
} from "./lib/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
// --port works in every shell; PORT=... is kept for existing setups.
const portFlag = process.argv.indexOf("--port");
const PORT_TEXT = (portFlag > 1 && process.argv[portFlag + 1]) || process.env.PORT || "5173";
const PORT = Number(PORT_TEXT);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`"${PORT_TEXT}" is not a valid port. Use a number such as 5180.`);
  process.exit(1);
}
// Bind to loopback by default so the board (and the Claude CLI it can trigger)
// is never exposed to the local network. Set HOST=0.0.0.0 to opt into LAN access.
const HOST = process.env.HOST || "127.0.0.1";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

// Collect a JSON request body (with a small size cap).
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) reject(new Error("Request body too large"));
    });
    req.on("end", () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

// Resolve "today" unless a valid explicit date is provided.
function resolveDate(value) {
  return isValidDate(value) ? value : todayStr();
}

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, rel);

  // Prevent path traversal outside the public directory.
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": CONTENT_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method;

  // GET /api/board?date=YYYY-MM-DD
  // openDay carries unfinished work forward when today is first opened.
  if (method === "GET" && pathname === "/api/board") {
    const date = resolveDate(url.searchParams.get("date"));
    return sendJson(res, 200, openDay(date));
  }

  // GET /api/dates
  if (method === "GET" && pathname === "/api/dates") {
    return sendJson(res, 200, { dates: listDates() });
  }

  // GET /api/settings -> { hiddenProjects } (category keys)
  if (method === "GET" && pathname === "/api/settings") {
    return sendJson(res, 200, readSettings());
  }

  // PUT /api/settings { hiddenProjects? } -> the saved settings
  if (method === "PUT" && pathname === "/api/settings") {
    const body = await readBody(req);
    return sendJson(res, 200, writeSettings(body));
  }

  // GET /api/projects -> every project on any day with its card counts
  if (method === "GET" && pathname === "/api/projects") {
    return sendJson(res, 200, { projects: listProjects() });
  }

  // POST /api/projects/rename { from, to } -> rename on every day; a `to`
  // that names another project merges the two.
  if (method === "POST" && pathname === "/api/projects/rename") {
    const body = await readBody(req);
    try {
      return sendJson(res, 200, renameProject(body.from, body.to));
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // POST /api/projects/delete { name, keepCards } -> delete on every day,
  // keeping its cards without a project (the default) or, only with
  // keepCards: false, deleting them too.
  if (method === "POST" && pathname === "/api/projects/delete") {
    const body = await readBody(req);
    try {
      return sendJson(res, 200, deleteProject(body.name, { keepCards: body.keepCards !== false }));
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // GET /api/search?q=text -> matching cards across all saved days, newest first
  if (method === "GET" && pathname === "/api/search") {
    const query = String(url.searchParams.get("q") || "").slice(0, 200);
    return sendJson(res, 200, searchCards(query));
  }

  // The AI endpoints below also take an optional `model` ("haiku", "sonnet" or
  // "opus"); lib/claude.js ignores anything else and uses the default.

  // POST /api/plan { date, categories?, exclude?, model? } -> AI focus
  // suggestion for the day's open cards (nothing is saved). Categories limit
  // the plan to those groups; hidden projects and `exclude` are left out.
  if (method === "POST" && pathname === "/api/plan") {
    const body = await readBody(req);
    const date = resolveDate(body.date);
    const toKeys = (list) => new Set(list.filter(Boolean).map((c) => catKey(String(c).trim())));
    const keys = toKeys(Array.isArray(body.categories) ? body.categories : [body.category]);
    const excluded = toKeys([
      ...(Array.isArray(body.exclude) ? body.exclude : []),
      ...readSettings().hiddenProjects,
    ]);
    const open = readBoard(date).cards.filter(
      (c) =>
        c.status !== "done" &&
        (keys.size === 0 || keys.has(catKey(c.category))) &&
        !(c.category && excluded.has(catKey(c.category)))
    );
    if (!open.length) return sendJson(res, 400, { error: "There are no open cards to plan." });
    return sendJson(res, 200, await planDay(open, body.model));
  }

  // POST /api/generate { text, category?, date?, model? } -> suggested cards (not saved)
  // When a category is given, every generated card gets it; otherwise the AI
  // picks a category per card, preferring the ones the board already uses.
  if (method === "POST" && pathname === "/api/generate") {
    const body = await readBody(req);
    const text = String(body.text || "").trim();
    if (!text) return sendJson(res, 400, { error: "Please provide some plan text." });
    const category = String(body.category || "").trim().slice(0, 40);
    const existing = new Map();
    const tags = new Map();
    for (const c of readBoard(resolveDate(body.date)).cards) {
      if (c.category && !existing.has(catKey(c.category))) existing.set(catKey(c.category), c.category);
      // With a fixed category, only its tags are worth suggesting.
      if (category && catKey(c.category) !== catKey(category)) continue;
      for (const t of c.tags || []) if (!tags.has(catKey(t))) tags.set(catKey(t), t);
    }
    const cards = await generateCards(text, category, [...existing.values()], body.model, [...tags.values()]);
    return sendJson(res, 200, { cards });
  }

  // POST /api/breakdown { title, description?, category?, tags?, model? } -> subtask suggestions (not saved)
  // The category and tags are passed through so subtasks inherit the parent card's.
  if (method === "POST" && pathname === "/api/breakdown") {
    const body = await readBody(req);
    const title = String(body.title || "").trim();
    if (!title) return sendJson(res, 400, { error: "Please provide the card to break down." });
    const description = String(body.description || "").trim();
    const category = String(body.category || "").trim().slice(0, 40);
    const tags = normalizeTags(body.tags);
    const cards = await breakdownCard(title, description, category, body.model, tags);
    return sendJson(res, 200, { cards });
  }

  // POST /api/cards/bulk { date, cards } -> save many cards
  if (method === "POST" && pathname === "/api/cards/bulk") {
    const body = await readBody(req);
    const date = resolveDate(body.date);
    if (!Array.isArray(body.cards)) return sendJson(res, 400, { error: "cards must be an array." });
    const created = addCards(date, body.cards, "ai");
    return sendJson(res, 201, { cards: created });
  }

  // POST /api/cards { date, title, description, category, tags, priority, status } -> save one manual card
  if (method === "POST" && pathname === "/api/cards") {
    const body = await readBody(req);
    const date = resolveDate(body.date);
    const card = addCard(date, {
      title: body.title,
      description: body.description,
      category: body.category,
      tags: body.tags,
      priority: body.priority,
      status: body.status,
      source: "manual",
    });
    return sendJson(res, 201, { card });
  }

  // PUT /api/cards/:id { date, ...patch }
  const matchPut = pathname.match(/^\/api\/cards\/([^/]+)$/);
  if (method === "PUT" && matchPut) {
    const body = await readBody(req);
    const date = resolveDate(body.date);
    const card = updateCard(date, decodeURIComponent(matchPut[1]), body);
    if (!card) return sendJson(res, 404, { error: "Card not found." });
    return sendJson(res, 200, { card });
  }

  // DELETE /api/cards/:id?date=YYYY-MM-DD
  const matchDel = pathname.match(/^\/api\/cards\/([^/]+)$/);
  if (method === "DELETE" && matchDel) {
    const date = resolveDate(url.searchParams.get("date"));
    const ok = deleteCard(date, decodeURIComponent(matchDel[1]));
    if (!ok) return sendJson(res, 404, { error: "Card not found." });
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: "Unknown endpoint." });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, url);
    } catch (err) {
      // Surface a clean message to the UI (e.g. Claude CLI not logged in).
      sendJson(res, 500, { error: err.message || "Internal server error" });
    }
    return;
  }

  serveStatic(req, res, url.pathname);
});

// Cards written before tags existed carry them as a "[H2/physics]" title
// prefix; move those into tags once. Later starts find nothing to move.
try {
  const moved = migrateTitlePrefixes();
  if (moved) console.log(`Moved the title prefixes of ${moved} card(s) into tags.`);
} catch (err) {
  console.error(`Could not move title prefixes into tags: ${err.message}`);
}

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} is already in use (5173 is also Vite's default).\n` +
        `Start it on another one, e.g.  npx prompt2issue --port 5180`
    );
  } else {
    console.error(`Could not start the server: ${err.message}`);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Prompt2Issue running at http://localhost:${PORT}`);
  console.log(`Board saved in ${DATA_DIR}`);
});
