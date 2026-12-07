// Prompt2Issue MCP server: lets any MCP client (Claude Code, Claude Desktop,
// Cursor, ...) read and update the local board, so a coding session can open
// issues for its project or check which ones are done.
//
// Speaks JSON-RPC 2.0 over stdio with no dependencies, and works on the same
// board files as the web app (the web server does not need to be running).
// Register it once for every Claude Code session with:
//   node mcp.js --install       (from a clone)
//   npx prompt2issue mcp --install

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

import {
  addCards,
  allCards,
  catKey,
  deleteProject,
  findCard,
  migrateTitlePrefixes,
  openDay,
  PRIORITIES,
  readSettings,
  renameProject,
  STATUSES,
  todayStr,
  updateCard,
} from "./lib/store.js";

const { version } = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Newest first; an unknown client version is answered with the newest one.
const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const INSTRUCTIONS = `Prompt2Issue is the user's local kanban board. Its cards are the user's issues, tasks and todos. Use these tools whenever the user asks to open, create, list or check issues/tasks/todos, asks what is left to do on a project, or asks whether issues are done.
- Categories are projects. Before creating cards, call list_categories and reuse the existing category of the current project (usually the repository or folder name, any casing). Only start a new category when none fits.
- A category marked hidden is a project the user has paused on the board. Still read and update its cards when asked, but do not suggest working on it unless the user brings it up.
- Card titles are short and actionable, with a one-sentence description, written in the user's language. Put labels such as a milestone or an area (e.g. "H2", "physics") in tags, not as a "[H2/physics]" prefix in the title; reuse the tags the project already has.
- To check whether issues are done: list the project's open cards, verify each one against the code and git history, report what you found, and move only clearly finished cards to done with move_cards. When unsure, ask the user first.`;

// Columns: todo = To Do, doing = In Progress, done = Done.
const STATUS_FILTERS = {
  open: ["todo", "doing"],
  todo: ["todo"],
  doing: ["doing"],
  done: ["done"],
  all: STATUSES,
};

// Make sure today's board exists, carrying unfinished work over from the most
// recent day exactly like opening the web app would.
function today() {
  const date = todayStr();
  openDay(date);
  return date;
}

// What a tool returns for a card.
function view(date, card) {
  return {
    id: card.id,
    title: card.title,
    description: card.description,
    status: card.status,
    priority: card.priority,
    category: card.category,
    tags: card.tags || [],
    date,
    daysOnBoard: (card.carryCount || 0) + 1,
  };
}

function requireTitle(value) {
  if (typeof value !== "string" || !value.trim()) throw new Error("Every card needs a non-empty title.");
}

const cardFields = {
  title: { type: "string", description: "Short, actionable title." },
  description: { type: "string", description: "One-sentence description." },
  priority: { type: "string", enum: PRIORITIES },
  status: {
    type: "string",
    enum: STATUSES,
    description: "todo = To Do, doing = In Progress, done = Done.",
  },
  category: { type: "string", description: "Project / category name." },
  tags: {
    type: "array",
    items: { type: "string" },
    maxItems: 6,
    description: 'Short labels inside the project, such as a milestone or area, e.g. ["H2", "physics"].',
  },
};

const TOOLS = [
  {
    name: "list_categories",
    description:
      "List the categories (projects) on the Prompt2Issue board with their To Do / In Progress / Done card counts. hidden: true marks a project the user has paused. Call this before creating cards to reuse the current project's existing category.",
    inputSchema: { type: "object", properties: {} },
    handler() {
      today();
      const hidden = new Set(readSettings().hiddenProjects);
      const byKey = new Map();
      let uncategorized = 0;
      for (const { card } of allCards()) {
        if (!card.category) {
          uncategorized++;
          continue;
        }
        const key = catKey(card.category);
        if (!byKey.has(key)) {
          byKey.set(key, { name: card.category, todo: 0, doing: 0, done: 0, ...(hidden.has(key) && { hidden: true }) });
        }
        byKey.get(key)[card.status]++;
      }
      const categories = [...byKey.values()].sort(
        (a, b) => b.todo + b.doing - (a.todo + a.doing) || a.name.localeCompare(b.name)
      );
      return { categories, uncategorized };
    },
  },
  {
    name: "list_cards",
    description:
      "List cards (issues/tasks) on the Prompt2Issue board, optionally only one category (project). Defaults to open cards (To Do and In Progress); use status 'done' or 'all' to include finished work from past days.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Only cards in this category (case-insensitive)." },
        status: {
          type: "string",
          enum: Object.keys(STATUS_FILTERS),
          description: "open (default) = To Do + In Progress.",
        },
        query: { type: "string", description: "Only cards whose title, description or tags contain this text." },
        tag: { type: "string", description: "Only cards with this tag (case-insensitive)." },
        limit: { type: "integer", minimum: 1, maximum: 500, description: "Default 100." },
      },
    },
    handler({ category, status = "open", query, tag, limit = 100 }) {
      const statuses = STATUS_FILTERS[status];
      if (!statuses) throw new Error(`Unknown status "${status}".`);
      today();
      const cat = category ? catKey(category).trim() : "";
      const q = query ? catKey(query).trim() : "";
      const t = tag ? catKey(tag).trim().replace(/^#+/, "") : "";
      const tags = (card) => (card.tags || []).map(catKey);
      const matches = allCards().filter(
        ({ card }) =>
          statuses.includes(card.status) &&
          (!cat || catKey(card.category) === cat) &&
          (!t || tags(card).includes(t)) &&
          (!q ||
            catKey(card.title).includes(q) ||
            catKey(card.description).includes(q) ||
            tags(card).some((x) => x.includes(q)))
      );
      const max = Math.min(Math.max(Number(limit) || 100, 1), 500);
      return { total: matches.length, cards: matches.slice(0, max).map(({ date, card }) => view(date, card)) };
    },
  },
  {
    name: "create_cards",
    description:
      "Open new issues: add cards to today's Prompt2Issue board. Give the project's category once (or per card). New cards land in To Do unless a status is given.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category (project) for every card that has none of its own." },
        cards: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: { type: "object", properties: cardFields, required: ["title"] },
        },
      },
      required: ["cards"],
    },
    handler({ cards, category = "" }) {
      if (!Array.isArray(cards) || cards.length === 0) throw new Error("cards must be a non-empty array.");
      if (cards.length > 50) throw new Error("Create at most 50 cards at a time.");
      cards.forEach((c) => requireTitle(c?.title));
      const date = today();
      const created = addCards(
        date,
        cards.map((c) => ({ ...c, category: c.category || category })),
        "ai"
      );
      return { date, created: created.map((card) => view(date, card)) };
    },
  },
  {
    name: "update_card",
    description:
      "Edit one card by id: title, description, priority, category, tags (replaces the list) or status (todo / doing / done). Only the given fields change.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Card id from list_cards." }, ...cardFields },
      required: ["id"],
    },
    handler({ id, title, description, priority, category, tags, status }) {
      if (title !== undefined) requireTitle(title);
      if (priority !== undefined && !PRIORITIES.includes(priority)) throw new Error(`Unknown priority "${priority}".`);
      if (status !== undefined && !STATUSES.includes(status)) throw new Error(`Unknown status "${status}".`);
      today();
      const found = findCard(id);
      if (!found) throw new Error(`No card with id "${id}".`);
      const card = updateCard(found.date, id, { title, description, priority, category, tags, status });
      return view(found.date, card);
    },
  },
  {
    name: "move_cards",
    description:
      "Move cards to another column, e.g. mark finished issues as done. status: todo = To Do, doing = In Progress, done = Done.",
    inputSchema: {
      type: "object",
      properties: {
        ids: { type: "array", minItems: 1, items: { type: "string" }, description: "Card ids from list_cards." },
        status: { type: "string", enum: STATUSES },
      },
      required: ["ids", "status"],
    },
    handler({ ids, status }) {
      if (!Array.isArray(ids) || ids.length === 0) throw new Error("ids must be a non-empty array.");
      if (!STATUSES.includes(status)) throw new Error(`Unknown status "${status}".`);
      today();
      const moved = ids.map((id) => {
        const found = findCard(id);
        if (!found) return { id, ok: false, error: "not found" };
        const card = updateCard(found.date, id, { status });
        return { id, ok: true, title: card.title, status: card.status };
      });
      return { moved };
    },
  },
  {
    name: "rename_category",
    description:
      "Rename a category (project) on every day of the board. If `to` is another existing category (any casing), the two are merged into it. Only when the user asks for it.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "The category to rename (case-insensitive)." },
        to: { type: "string", description: "Its new name, or an existing category to merge it into." },
      },
      required: ["from", "to"],
    },
    handler({ from, to }) {
      today();
      return renameProject(from, to);
    },
  },
  {
    name: "delete_category",
    description:
      "Delete a category (project) on every day of the board. By default its cards stay, without a category; with delete_cards: true they are deleted for good, which cannot be undone. Only when the user explicitly asks; confirm with them before deleting cards.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The category to delete (case-insensitive)." },
        delete_cards: { type: "boolean", description: "Also delete its cards. Default false." },
      },
      required: ["name"],
    },
    handler({ name, delete_cards = false }) {
      today();
      return deleteProject(name, { keepCards: delete_cards !== true });
    },
  },
];

// --- JSON-RPC over stdio ------------------------------------------------------

function rpcError(code, message) {
  return Object.assign(new Error(message), { code });
}

function callTool({ name, arguments: args }) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw rpcError(-32602, `Unknown tool "${name}".`);
  try {
    const result = tool.handler(args || {});
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  } catch (err) {
    // Tool failures go back to the model as a result it can read and fix.
    return { content: [{ type: "text", text: err.message }], isError: true };
  }
}

function dispatch(method, params) {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: PROTOCOL_VERSIONS.includes(params.protocolVersion)
          ? params.protocolVersion
          : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "prompt2issue", version },
        instructions: INSTRUCTIONS,
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
    case "tools/call":
      return callTool(params);
    default:
      throw rpcError(-32601, `Method not found: ${method}`);
  }
}

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function handle(message) {
  const { id, method, params } = message || {};
  // Notifications (no id) and responses to our own requests need no reply.
  if (id === undefined || id === null || typeof method !== "string") return;
  try {
    send({ jsonrpc: "2.0", id, result: dispatch(method, params || {}) });
  } catch (err) {
    send({ jsonrpc: "2.0", id, error: { code: err.code || -32603, message: err.message } });
  }
}

function serve() {
  // stderr is safe to use: MCP clients only read protocol messages from stdout.
  console.error(`Prompt2Issue MCP server running on stdio (${RUN} --help for setup commands).`);
  // Same one-time move of "[H2/physics]" title prefixes into tags as the web server.
  try {
    migrateTitlePrefixes();
  } catch (err) {
    console.error(`Could not move title prefixes into tags: ${err.message}`);
  }
  readline.createInterface({ input: process.stdin }).on("line", (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    for (const m of Array.isArray(message) ? message : [message]) handle(m);
  });
}

// --- Setup commands -----------------------------------------------------------
// MCP clients start this file with stdin as a pipe. Run by hand, it offers
// setup commands instead, so nobody has to type this file's absolute path.

const SERVER_NAME = "prompt2issue";
const SELF = fileURLToPath(import.meta.url);
// Started through cli.js (npx or a global install) rather than `node mcp.js`.
const VIA_CLI = path.basename(process.argv[1] ?? "") !== path.basename(SELF);
const RUN = VIA_CLI ? "prompt2issue mcp" : "node mcp.js";

const HELP = `Prompt2Issue MCP server — MCP clients start it and talk to it over stdin/stdout.

  ${RUN} --install     register it for every Claude Code session
  ${RUN} --uninstall   remove that registration
  ${RUN} --config      print the config snippet for other MCP clients
`;

// How an MCP client should start this server. npx runs packages from a cache
// folder that cleanups and new versions replace, so from there the client is
// pointed at npx itself (through cmd on Windows, which cannot start npx.cmd
// directly); a clone or a global install has a lasting path to this file.
function launchCommand() {
  if (!SELF.split(path.sep).includes("_npx")) return ["node", SELF];
  const npx = ["npx", "-y", "prompt2issue", "mcp"];
  return process.platform === "win32" ? ["cmd", "/c", ...npx] : npx;
}

function clientConfig() {
  const [command, ...args] = launchCommand();
  return JSON.stringify({ mcpServers: { [SERVER_NAME]: { command, args } } }, null, 2);
}

// Run the Claude Code CLI; returns its exit status, or null if it is missing.
function claudeCli(args, quiet = false) {
  const result = spawnSync("claude", args, { stdio: quiet ? "ignore" : "inherit" });
  return result.error ? null : result.status;
}

function install() {
  // Replace an earlier registration, e.g. from before the folder was moved.
  claudeCli(["mcp", "remove", SERVER_NAME, "--scope", "user"], true);
  const status = claudeCli(["mcp", "add", "--scope", "user", SERVER_NAME, "--", ...launchCommand()]);
  if (status === null) {
    console.error(
      'Could not run the "claude" CLI. Install Claude Code, or add this to your MCP client config:\n'
    );
    console.log(clientConfig());
    return 1;
  }
  if (status === 0) {
    console.log(
      `\nDone. In any new Claude Code session, try: "open issues for this project: ..."` +
        `\nor "are this project's issues done?"`
    );
  }
  return status;
}

function uninstall() {
  const status = claudeCli(["mcp", "remove", SERVER_NAME, "--scope", "user"]);
  if (status === null) console.error('Could not run the "claude" CLI.');
  return status ?? 1;
}

const command = process.argv[2];
if (command === "--install") {
  process.exitCode = install();
} else if (command === "--uninstall") {
  process.exitCode = uninstall();
} else if (command === "--config") {
  console.log(clientConfig());
} else if (command || process.stdin.isTTY) {
  if (command && command !== "--help") {
    console.error(`Unknown option "${command}".\n`);
    process.exitCode = 1;
  }
  console.log(HELP);
} else {
  serve();
}
