// Persistence layer: one JSON file per day, <data dir>/YYYY-MM-DD.json.
// Human-readable, easy to back up, and a day's history is just a file listing.

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// P2I_DATA_DIR points the board at another folder (e.g. a demo board).
// Otherwise a clone that already keeps its board in data/ next to the code
// goes on using it, and everyone else gets ~/.prompt2issue: installed through
// npm, the code sits in a folder that upgrades and cache cleanups replace.
const LEGACY_DATA_DIR = path.join(__dirname, "..", "data");
export const DATA_DIR = process.env.P2I_DATA_DIR
  ? path.resolve(process.env.P2I_DATA_DIR)
  : fs.existsSync(LEGACY_DATA_DIR)
    ? LEGACY_DATA_DIR
    : path.join(os.homedir(), ".prompt2issue");

export const STATUSES = ["todo", "doing", "done"];
export const PRIORITIES = ["high", "medium", "low"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Create the data directory on demand so the repo can ship without it.
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Local-time YYYY-MM-DD (the user's "today", not UTC).
export function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidDate(date) {
  return typeof date === "string" && DATE_RE.test(date);
}

function filePath(date) {
  return path.join(DATA_DIR, `${date}.json`);
}

// Read a day's board, returning an empty board when the file does not exist.
export function readBoard(date) {
  const file = filePath(date);
  if (!fs.existsSync(file)) return { date, cards: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return { date, cards: Array.isArray(parsed.cards) ? parsed.cards : [] };
  } catch {
    // Corrupt file: fail soft with an empty board rather than crashing.
    return { date, cards: [] };
  }
}

function writeBoard(board) {
  ensureDataDir();
  fs.writeFileSync(filePath(board.date), JSON.stringify(board, null, 2));
}

// Dates that have a saved plan, newest first.
export function listDates() {
  ensureDataDir();
  return fs
    .readdirSync(DATA_DIR)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""))
    .filter(isValidDate)
    .sort()
    .reverse();
}

// Case-insensitive category key: "Oyun" and "oyun" are the same category.
// Turkish locale lowercases "İ" to "i" and "I" to "ı"; folding "ı" into "i"
// as well keeps English words matching too ("Issue" = "issue"). Also used for
// case-insensitive text search.
export const catKey = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i");

// Every saved card with the day it lives in: newest day first, board order
// within a day. Carry-over moves cards rather than copying them, so each card
// appears once.
export function allCards() {
  const entries = [];
  for (const date of listDates()) {
    for (const card of readBoard(date).cards) entries.push({ date, card });
  }
  return entries;
}

// Locate a card by id on any saved day: { date, card } or undefined.
export function findCard(id) {
  return allCards().find((entry) => entry.card.id === id);
}

// Search every saved day for cards whose title or description contains the
// query (case-insensitive). Newest days first, at most `limit` results.
export function searchCards(query, limit = 50) {
  const q = catKey(query).trim();
  if (!q) return { results: [], truncated: false };
  const matches = allCards().filter(
    ({ card }) =>
      catKey(card.title).includes(q) ||
      catKey(card.description).includes(q) ||
      (card.tags || []).some((t) => catKey(t).includes(q))
  );
  return { results: matches.slice(0, limit), truncated: matches.length > limit };
}

// Resolve a raw category against the board: if a card already uses the same
// category in any casing, reuse that casing so one category never splits into
// casing variants. `excludeId` lets an edited card recase its own category
// when no other card shares it.
function canonicalCategory(board, raw, excludeId) {
  const value = String(raw || "").trim().slice(0, 40);
  if (!value) return "";
  const match = board.cards.find(
    (c) => c.category && c.id !== excludeId && catKey(c.category) === catKey(value)
  );
  return match ? match.category : value;
}

// --- Tags ------------------------------------------------------------------------
// Short labels inside a project, such as a milestone or an area ("H2",
// "physics"). They used to be written as a "[H2/physics]" prefix in the title;
// such a prefix is turned into tags whenever a card is saved, and once for
// the existing cards when the server starts.

const MAX_TAGS = 6;
const TITLE_PREFIX_RE = /^\s*\[([^[\]]{1,60})\]\s*/;

// A clean tag list from an array or a "H2, physics" string: no leading "#",
// spaces become "-", at most 24 characters, no duplicates in any casing, at
// most six.
export function normalizeTags(input) {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,\s]+/) : [];
  const seen = new Set();
  const tags = [];
  for (const raw of list) {
    const tag = String(raw ?? "").trim().replace(/^#+/, "").replace(/\s+/g, "-").slice(0, 24);
    if (!tag || seen.has(catKey(tag))) continue;
    seen.add(catKey(tag));
    tags.push(tag);
    if (tags.length === MAX_TAGS) break;
  }
  return tags;
}

// "[H2/physics] Fix the jump" -> { title: "Fix the jump", tags: ["H2", "physics"] }.
// A title that is nothing but a prefix keeps it.
export function splitTitlePrefix(rawTitle) {
  let title = String(rawTitle || "").trim();
  const tags = [];
  let match;
  while ((match = title.match(TITLE_PREFIX_RE)) && title.slice(match[0].length).trim()) {
    tags.push(...match[1].split("/"));
    title = title.slice(match[0].length).trim();
  }
  return { title, tags: normalizeTags(tags) };
}

// Move title prefixes into tags on every day. Later runs find nothing to do.
// Returns how many cards changed.
export function migrateTitlePrefixes() {
  let moved = 0;
  for (const date of listDates()) {
    const board = readBoard(date);
    let changed = false;
    for (const card of board.cards) {
      const { title, tags } = splitTitlePrefix(card.title);
      if (!tags.length) continue;
      card.title = title;
      card.tags = normalizeTags([...tags, ...(card.tags || [])]);
      changed = true;
      moved++;
    }
    if (changed) writeBoard(board);
  }
  return moved;
}

// Normalize an arbitrary card-like object into a complete, valid card.
function normalizeCard(input) {
  const status = STATUSES.includes(input.status) ? input.status : "todo";
  const priority = PRIORITIES.includes(input.priority) ? input.priority : "medium";
  const { title, tags: prefixTags } = splitTitlePrefix(input.title);
  return {
    id: randomUUID(),
    title: title || "Untitled",
    description: String(input.description || "").trim(),
    category: String(input.category || "").trim().slice(0, 40),
    tags: normalizeTags([...prefixTags, ...normalizeTags(input.tags)]),
    priority,
    status,
    source: input.source === "ai" ? "ai" : "manual",
    carryCount: 0, // how many times this card has rolled over to a new day
    createdAt: new Date().toISOString(),
  };
}

// Open a day's board. For TODAY only, if it has no file yet, seed it by
// carrying over the unfinished cards from the most recent previous day (a
// move, not a copy). Browsing any other date never mutates anything.
export function openDay(date) {
  if (fs.existsSync(filePath(date))) return readBoard(date);
  if (date !== todayStr()) return { date, cards: [] };

  const prevDate = listDates().find((d) => d < date);
  if (!prevDate) return { date, cards: [] };

  const prev = readBoard(prevDate);
  const carried = prev.cards.filter((c) => c.status !== "done");
  if (carried.length === 0) return { date, cards: [] };

  // Bump the carry counter and detach the cards from the previous day.
  for (const card of carried) card.carryCount = (card.carryCount || 0) + 1;
  prev.cards = prev.cards.filter((c) => c.status === "done");
  if (prev.cards.length === 0) {
    fs.unlinkSync(filePath(prevDate)); // keep history free of empty days
  } else {
    writeBoard(prev);
  }

  const today = { date, cards: carried };
  writeBoard(today);
  return today;
}

export function addCards(date, cards, source) {
  const board = readBoard(date);
  const created = [];
  // Push one at a time so cards within the same batch also share a casing.
  for (const c of cards) {
    const card = normalizeCard({ ...c, source: source || c.source });
    card.category = canonicalCategory(board, card.category);
    board.cards.push(card);
    created.push(card);
  }
  writeBoard(board);
  return created;
}

export function addCard(date, card) {
  return addCards(date, [card], card.source)[0];
}

// Apply an allow-listed patch to a single card and persist.
export function updateCard(date, id, patch) {
  const board = readBoard(date);
  const card = board.cards.find((c) => c.id === id);
  if (!card) return null;

  if (patch.tags !== undefined) card.tags = normalizeTags(patch.tags);
  if (typeof patch.title === "string") {
    // A "[H2/physics]" prefix in the new title becomes tags.
    const { title, tags } = splitTitlePrefix(patch.title);
    card.title = title;
    if (tags.length) card.tags = normalizeTags([...tags, ...(card.tags || [])]);
  }
  if (typeof patch.description === "string") card.description = patch.description.trim();
  if (typeof patch.category === "string")
    card.category = canonicalCategory(board, patch.category, card.id);
  if (PRIORITIES.includes(patch.priority)) card.priority = patch.priority;
  if (STATUSES.includes(patch.status)) card.status = patch.status;

  // Optional reorder: place the card at `position` within its (new) column.
  // Column order is the card's relative order inside board.cards.
  if (Number.isInteger(patch.position) && patch.position >= 0) {
    board.cards = board.cards.filter((c) => c.id !== id);
    const sameStatus = board.cards.filter((c) => c.status === card.status);
    const anchor = sameStatus[patch.position];
    const insertAt = anchor ? board.cards.indexOf(anchor) : board.cards.length;
    board.cards.splice(insertAt, 0, card);
  }

  writeBoard(board);
  return card;
}

export function deleteCard(date, id) {
  const board = readBoard(date);
  const before = board.cards.length;
  board.cards = board.cards.filter((c) => c.id !== id);
  if (board.cards.length === before) return false;
  writeBoard(board);
  return true;
}

// --- Settings ------------------------------------------------------------------
// Board-wide settings live next to the day files in settings.json (its name is
// not a date, so listDates never mistakes it for a day). For now this is the
// list of hidden (paused) projects, as category keys, shared by every browser
// and by the MCP server.

function settingsPath() {
  return path.join(DATA_DIR, "settings.json");
}

const keyList = (list) =>
  [...new Set((Array.isArray(list) ? list : []).map((s) => catKey(String(s).trim())).filter(Boolean))].slice(0, 500);

export function readSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(), "utf8"));
    return { hiddenProjects: keyList(saved.hiddenProjects) };
  } catch {
    return { hiddenProjects: [] };
  }
}

// Merge a patch into the settings and save them; returns the new settings.
export function writeSettings(patch) {
  const settings = readSettings();
  if (patch && "hiddenProjects" in patch) settings.hiddenProjects = keyList(patch.hiddenProjects);
  ensureDataDir();
  fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  return settings;
}

// --- Projects across all days -----------------------------------------------------
// A project is a category; the same project can appear on many days, in any
// casing. These helpers work on every saved day at once.

const inProject = (card, key) => Boolean(card.category) && catKey(card.category) === key;

// Local YYYY-MM-DD of a Date.
const dayOf = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Whole days from one YYYY-MM-DD to another.
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

// Monday of the current week, as YYYY-MM-DD.
function weekStart() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayOf(d);
}

// Every project on any day with its card counts, most open cards first:
// [{ name, key, todo, doing, done, days, oldestOpenDays, doneThisWeek }].
// oldestOpenDays is how many days ago the oldest open card was created (null
// with no open cards); doneThisWeek counts done cards on days since Monday,
// since a finished card stays in the day it was completed.
export function listProjects() {
  const today = todayStr();
  const monday = weekStart();
  const byKey = new Map();
  for (const date of listDates()) {
    for (const card of readBoard(date).cards) {
      if (!card.category) continue;
      const key = catKey(card.category);
      if (!byKey.has(key)) {
        byKey.set(key, {
          name: card.category,
          key,
          todo: 0,
          doing: 0,
          done: 0,
          dates: new Set(),
          oldestOpenDays: null,
          doneThisWeek: 0,
        });
      }
      const project = byKey.get(key);
      const status = STATUSES.includes(card.status) ? card.status : "todo";
      project[status]++;
      project.dates.add(date);
      if (status === "done") {
        if (date >= monday) project.doneThisWeek++;
      } else {
        const created = Date.parse(card.createdAt);
        const age = Number.isNaN(created)
          ? daysBetween(date, today) + (card.carryCount || 0)
          : daysBetween(dayOf(new Date(created)), today);
        project.oldestOpenDays = Math.max(project.oldestOpenDays ?? 0, age);
      }
    }
  }
  return [...byKey.values()]
    .map(({ dates, ...p }) => ({ ...p, days: dates.size }))
    .sort((a, b) => b.todo + b.doing - (a.todo + a.doing) || a.name.localeCompare(b.name, "tr"));
}

// Rename a project on every day. When `to` is another project that already
// exists (any casing), the two are merged under that project's spelling;
// renaming to a different casing of the same name just recases it. A hidden
// project stays hidden under its new name, but a merge takes the target's
// visibility. Returns { name, merged, cards, days }.
export function renameProject(from, to) {
  const fromKey = catKey(String(from || "").trim());
  const target = String(to || "").trim().slice(0, 40);
  if (!fromKey) throw new Error("Pick a project to rename.");
  if (!target) throw new Error("The new name cannot be empty.");
  const targetKey = catKey(target);

  const existing =
    targetKey !== fromKey && allCards().find(({ card }) => inProject(card, targetKey));
  const name = existing ? existing.card.category : target;

  let cards = 0;
  let days = 0;
  for (const date of listDates()) {
    const board = readBoard(date);
    let changed = false;
    for (const card of board.cards) {
      const moving = inProject(card, fromKey);
      // A merge also evens out the target's own casing across days.
      if ((moving || inProject(card, targetKey)) && card.category !== name) {
        card.category = name;
        changed = true;
      }
      if (moving) cards++;
    }
    if (changed) {
      writeBoard(board);
      days++;
    }
  }
  if (!cards) throw new Error(`There is no project named "${from}".`);

  const hidden = new Set(readSettings().hiddenProjects);
  if (hidden.delete(fromKey)) {
    if (!existing) hidden.add(targetKey);
    writeSettings({ hiddenProjects: [...hidden] });
  }
  return { name, merged: Boolean(existing), cards, days };
}

// Delete a project on every day: its cards stay, without a project, unless
// keepCards is false, which deletes them too. A past day left empty is
// removed, like carry-over does. Returns { cards, days }.
export function deleteProject(name, { keepCards = true } = {}) {
  const key = catKey(String(name || "").trim());
  if (!key) throw new Error("Pick a project to delete.");
  let cards = 0;
  let days = 0;
  for (const date of listDates()) {
    const board = readBoard(date);
    const matches = board.cards.filter((card) => inProject(card, key));
    if (!matches.length) continue;
    if (keepCards) for (const card of matches) card.category = "";
    else board.cards = board.cards.filter((card) => !inProject(card, key));
    cards += matches.length;
    days++;
    if (board.cards.length === 0 && date !== todayStr()) fs.unlinkSync(filePath(date));
    else writeBoard(board);
  }
  if (!cards) throw new Error(`There is no project named "${name}".`);

  const hidden = new Set(readSettings().hiddenProjects);
  if (hidden.delete(key)) writeSettings({ hiddenProjects: [...hidden] });
  return { cards, days };
}
