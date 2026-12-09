// Frontend logic for Prompt2Issue. Vanilla JS, no build step.
// UI strings, code and comments are English.

const STATUS_LABELS = { todo: "To do", doing: "In progress", done: "Done" };
const PRIORITY_LABELS = { high: "High", medium: "Medium", low: "Low" };

// Current board date in YYYY-MM-DD (local). Defaults to today.
let currentDate = todayStr();

// Last loaded cards and the text filter of the search box.
let boardCards = [];
let textFilter = "";

// Category filter. `selectedCats` holds the chosen category keys and is
// remembered across reloads; `activeKeys` is the part of it that exists on the
// board being shown (empty = show all), so a selection made on another day
// never hides everything. `boardCats` lists this board's categories.
const CATEGORY_FILTER_KEY = "categoryFilter";
let selectedCats = loadKeySet(CATEGORY_FILTER_KEY);
let activeKeys = new Set();
let boardCats = [];
// Hidden (paused) projects, by category key, on every day. Their cards stay
// saved but leave the board, its counts, the export and Plan my day until the
// project is shown again from "Hidden projects" in the sidebar. Saved on the
// server (settings.json), so every browser and the MCP server share them.
let hiddenCats = new Set();
const isHiddenCard = (c) => Boolean(c.category) && hiddenCats.has(catKey(c.category));
const shownCards = () => boardCards.filter((c) => !isHiddenCard(c));
// When true, the search box also looks through every saved day.
let searchAllDays = false;

// How cards are ordered inside each column. "manual" is the saved order that
// dragging changes; the others only sort the view and never touch the saved
// order. Ties keep the manual order (Array#sort is stable). Remembered.
const SORT_KEY = "cardSort";
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const createdTime = (card) => Date.parse(card.createdAt) || 0;
const SORTS = {
  priority: (a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1),
  newest: (a, b) => createdTime(b) - createdTime(a),
  oldest: (a, b) => createdTime(a) - createdTime(b),
};
let cardSort = Object.hasOwn(SORTS, localStorage.getItem(SORT_KEY))
  ? localStorage.getItem(SORT_KEY)
  : "manual";

// Group by project: each column shows its cards under foldable project
// headings. Folded groups are remembered per column ("todo|alpha").
const GROUP_KEY = "groupByProject";
const COLLAPSED_KEY = "collapsedGroups";
let groupByProject = localStorage.getItem(GROUP_KEY) === "1";
let collapsedGroups = loadKeySet(COLLAPSED_KEY);
const groupId = (status, key) => `${status}|${key}`;

// The AI model picked next to Generate cards is used for every AI action
// (generate, break down, plan my day) and remembered across reloads.
const MODEL_KEY = "aiModel";

// --- Small DOM / API helpers -------------------------------------------------

const $ = (sel) => document.querySelector(sel);

// Case-insensitive category key: "Oyun" and "oyun" are the same category.
// Turkish locale lowercases "İ" to "i" and "I" to "ı"; folding "ı" into "i"
// as well keeps English words matching too ("Issue" = "issue").
// Keep in sync with lib/store.js.
const catKey = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i");

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

async function api(method, url, body) {
  const opts = { method, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// --- Icons ---------------------------------------------------------------------
// 16px outline icons on a 24-unit grid, drawn in currentColor.
const ICONS = {
  pencil: '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M14 7l3 3"/>',
  split: '<path d="M21 6H9M21 12h-8M21 18h-8"/><path d="M4 4v6a2 2 0 0 0 2 2h3M4 10v6a2 2 0 0 0 2 2h3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  sparkle: '<path d="M11 3.5l1.9 5.1 5.1 1.9-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z"/><path d="M18.5 15v5M16 17.5h5"/>',
  repeat: '<path d="M17 3.5l3 3-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12"/><path d="M7 20.5l-3-3 3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20.5 14A8.5 8.5 0 1 1 10 3.5a6.5 6.5 0 0 0 10.5 10.5z"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff:
    '<path d="M10.5 5.6c.5-.1 1-.1 1.5-.1 6 0 9.5 6.5 9.5 6.5a16.5 16.5 0 0 1-2.4 3.2M6.6 6.6C4 8.3 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.8 0 3.4-.6 4.8-1.4"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/><path d="M3.5 3.5l17 17"/>',
  chevron: '<path d="M9.5 6l6 6-6 6"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
};

function icon(name) {
  const tpl = document.createElement("template");
  tpl.innerHTML =
    '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return tpl.content.firstChild;
}

// Put the icon named by data-icon at the start of each element in the page.
function drawStaticIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => el.prepend(icon(el.dataset.icon)));
}

function iconButton(name, label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "icon-btn";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.appendChild(icon(name));
  btn.addEventListener("click", onClick);
  return btn;
}

// --- Board loading & rendering ----------------------------------------------

async function loadBoard() {
  const [data, stats] = await Promise.all([
    api("GET", `/api/board?date=${currentDate}`),
    // Project statistics across all days; the board works without them.
    api("GET", "/api/projects").catch(() => null),
  ]);
  if (stats) projectStats = new Map(stats.projects.map((p) => [p.key, p]));
  // Cards waiting to be deleted (see removeCard) stay off the board.
  boardCards = (data.cards || []).filter((c) => !hiddenIds.has(c.id));
  refreshCategories();
  renderBoard(boardCards);
  renderFocus();
  renderHistory();
  markCurrentDayResults();
}

// --- Categories --------------------------------------------------------------

// A set of category keys saved in localStorage.
function loadKeySet(storageKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function saveSelectedCats() {
  localStorage.setItem(CATEGORY_FILTER_KEY, JSON.stringify([...selectedCats]));
}

// Hidden projects used to be kept in each browser's localStorage.
const LEGACY_HIDDEN_KEY = "hiddenProjects";

// Load the server's settings. The first time, hidden projects this browser
// kept locally move to the server (unless it already has some).
async function loadSettings() {
  const settings = await api("GET", "/api/settings");
  const legacy = loadKeySet(LEGACY_HIDDEN_KEY);
  localStorage.removeItem(LEGACY_HIDDEN_KEY);
  if (legacy.size && !settings.hiddenProjects.length) {
    hiddenCats = legacy;
    await saveHiddenCats();
  } else {
    hiddenCats = new Set(settings.hiddenProjects);
  }
}

async function saveHiddenCats() {
  try {
    await api("PUT", "/api/settings", { hiddenProjects: [...hiddenCats] });
  } catch (err) {
    setStatus(`Could not save the hidden projects: ${err.message}`, "error");
  }
}

// Settings first, so hidden projects never flash onto the board.
async function loadSettingsAndBoard() {
  try {
    await loadSettings();
  } catch (err) {
    setStatus(`Could not load settings: ${err.message}`, "error");
  }
  await loadBoard();
}

// A stable color per category, so a project looks the same everywhere: the
// name is hashed onto one of 12 evenly spaced hues.
function catHue(name) {
  let hash = 0;
  for (const ch of catKey(name)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return (hash % 12) * 30;
}

function paintCategory(el, name) {
  el.style.setProperty("--cat-h", catHue(name));
}

// Display name of an active category key.
const catName = (key) => boardCats.find((c) => c.key === key)?.name || key;

// The active categories' display names, e.g. for Plan my day.
const activeCatNames = () => [...activeKeys].map(catName);

// Recompute this board's categories (deduped case-insensitively, first-seen
// casing, with open/done counts and whether they are hidden) and the active
// filter, then redraw the chips. A hidden project is never part of the filter.
function refreshCategories() {
  const byKey = new Map();
  for (const c of boardCards) {
    if (!c.category) continue;
    const key = catKey(c.category);
    if (!byKey.has(key)) {
      byKey.set(key, { key, name: c.category, open: 0, done: 0, hidden: hiddenCats.has(key) });
    }
    byKey.get(key)[c.status === "done" ? "done" : "open"]++;
  }
  boardCats = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
  activeKeys = new Set(
    boardCats.filter((c) => !c.hidden && selectedCats.has(c.key)).map((c) => c.key)
  );
  renderCategoryChips();
  syncAiCategory();

  // Offer the same categories as suggestions wherever a category can be typed.
  const datalist = $("#category-options");
  datalist.innerHTML = "";
  for (const cat of boardCats) {
    const opt = document.createElement("option");
    opt.value = cat.name;
    datalist.appendChild(opt);
  }
}

// The Projects list in the sidebar: "All projects", then each project with its
// open-card count. A click shows only that project (clicked again: all);
// Ctrl/Cmd/Shift+click adds it to the selection or takes it out. Each project
// has a hide button; hidden ones are listed under "Hidden projects" instead.
function renderCategoryChips() {
  const wrap = $("#category-chips");
  wrap.innerHTML = "";
  wrap.appendChild(
    projectItem({
      name: "All projects",
      count: shownCards().filter((c) => c.status !== "done").length,
      active: activeKeys.size === 0,
      title: "Show every project",
      onClick: () => setCategorySelection(new Set()),
    })
  );
  for (const cat of boardCats.filter((c) => !c.hidden)) {
    wrap.appendChild(
      projectRow(
        projectItem({
          name: cat.name,
          hue: catHue(cat.name),
          count: cat.open,
          active: activeKeys.has(cat.key),
          idle: cat.open === 0,
          title:
            `This day: ${cat.open} open, ${cat.done} done.` +
            (projectStats.has(cat.key) ? `\nAll days: ${statsSummary(projectStats.get(cat.key))}.` : "") +
            "\nClick to show only this project; Ctrl+click to combine.",
          onClick: (e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
              const next = new Set(activeKeys);
              if (next.has(cat.key)) next.delete(cat.key);
              else next.add(cat.key);
              setCategorySelection(next);
            } else {
              selectOnlyCategory(cat.name);
            }
          },
        }),
        iconButton("pencil", `Manage ${cat.name}`, () => openProjectManager(cat.name)),
        iconButton("eyeOff", `Hide ${cat.name}`, () => setProjectHidden(cat.key, true))
      )
    );
  }

  const hidden = boardCats.filter((c) => c.hidden);
  $("#hidden-projects").hidden = hidden.length === 0;
  $("#hidden-count").textContent = hidden.length;
  const list = $("#hidden-chips");
  list.innerHTML = "";
  for (const cat of hidden) {
    const show = () => setProjectHidden(cat.key, false);
    list.appendChild(
      projectRow(
        projectItem({
          name: cat.name,
          hue: catHue(cat.name),
          count: cat.open,
          active: false,
          idle: true,
          title: `Hidden: ${cat.open} open, ${cat.done} done. Click to show this project again.`,
          onClick: show,
        }),
        iconButton("pencil", `Manage ${cat.name}`, () => openProjectManager(cat.name)),
        iconButton("eye", `Show ${cat.name}`, show)
      )
    );
  }
}

// A sidebar project with its buttons (manage, then hide/show), which take the
// count's place on hover.
function projectRow(item, manage, toggle) {
  const row = document.createElement("div");
  row.className = "project-row";
  const actions = document.createElement("div");
  actions.className = "project-actions";
  toggle.classList.add("project-toggle");
  actions.append(manage, toggle);
  row.append(item, actions);
  return row;
}

// Hide a project (it also leaves the filter) or show it again.
function setProjectHidden(key, hidden) {
  if (hidden) {
    hiddenCats.add(key);
    if (selectedCats.delete(key)) saveSelectedCats();
  } else {
    hiddenCats.delete(key);
  }
  saveHiddenCats();
  refreshCategories();
  renderBoard(boardCards);
  renderFocus();
}

// --- Manage a project: rename, merge or delete it on every day ---------------------

let managedProject = null; // { name, key, todo, doing, done, days } from /api/projects
let allProjects = [];

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const projectTotal = (p) => p.todo + p.doing + p.done;

async function openProjectManager(name) {
  closeMenu();
  try {
    ({ projects: allProjects } = await api("GET", "/api/projects"));
  } catch (err) {
    setStatus(err.message, "error");
    return;
  }
  managedProject = allProjects.find((p) => p.key === catKey(name));
  if (!managedProject) return;
  const p = managedProject;
  $("#project-modal-name").textContent = p.name;
  $("#project-modal-dot").style.setProperty("--cat-h", catHue(p.name));
  $("#project-stats").textContent = projectStatsText(p);
  const options = $("#project-options");
  options.innerHTML = "";
  for (const other of allProjects.filter((x) => x.key !== p.key)) {
    const opt = document.createElement("option");
    opt.value = other.name;
    options.appendChild(opt);
  }
  $("#project-name").value = p.name;
  $("#delete-cards-label").textContent = `Delete its ${plural(projectTotal(p), "card")} on every day too`;
  document.querySelector('input[name="project-delete-mode"][value="keep"]').checked = true;
  $("#project-error").hidden = true;
  updateProjectForm();
  $("#project-modal").hidden = false;
  $("#project-name").select();
}

function projectStatsText(p) {
  const oldest = oldestText(p.oldestOpenDays);
  return (
    `${plural(projectTotal(p), "card")} on ${plural(p.days, "day")}: ${p.todo + p.doing} open, ${p.done} done. ` +
    `${oldest ? `${oldest[0].toUpperCase()}${oldest.slice(1)}; ` : ""}${p.doneThisWeek} done this week.`
  );
}

// The rename button and the merge hint follow the typed name.
function updateProjectForm() {
  const p = managedProject;
  const value = $("#project-name").value.trim();
  const target = allProjects.find((x) => x.key === catKey(value) && x.key !== p.key);
  const btn = $("#project-rename");
  btn.disabled = !value || value === p.name;
  btn.textContent = target ? `Merge into ${target.name}` : "Rename";
  const hint = $("#project-merge-hint");
  hint.hidden = !target;
  if (target) {
    hint.textContent = `${target.name} already exists, so the two become one project with ${plural(
      projectTotal(target) + projectTotal(p),
      "card"
    )}.`;
  }
}

function showProjectError(message) {
  $("#project-error").textContent = message;
  $("#project-error").hidden = false;
}

// The filter, folded groups and the Generate project field follow a project
// that was renamed (to `to`) or deleted (`to` empty).
function moveProjectKey(from, to, toName) {
  if (selectedCats.delete(from)) {
    if (to) selectedCats.add(to);
    saveSelectedCats();
  }
  let folded = false;
  for (const id of [...collapsedGroups]) {
    const [status, key] = id.split("|");
    if (key !== from) continue;
    collapsedGroups.delete(id);
    if (to) collapsedGroups.add(groupId(status, to));
    folded = true;
  }
  if (folded) localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsedGroups]));
  const input = $("#ai-category");
  if (input.value.trim() && catKey(input.value.trim()) === from) {
    input.value = toName || "";
    autoAiCategory = input.value;
  }
}

async function renameManagedProject() {
  const p = managedProject;
  const to = $("#project-name").value.trim();
  if (!p || !to || to === p.name) return;
  $("#project-rename").disabled = true;
  try {
    const result = await api("POST", "/api/projects/rename", { from: p.name, to });
    moveProjectKey(p.key, catKey(result.name), result.name);
    $("#project-modal").hidden = true;
    setStatus(
      result.merged
        ? `Merged ${p.name} into ${result.name}: ${plural(result.cards, "card")} moved.`
        : `Renamed ${p.name} to ${result.name} on ${plural(result.days, "day")}.`,
      ""
    );
    await loadSettingsAndBoard();
  } catch (err) {
    showProjectError(err.message);
    updateProjectForm();
  }
}

async function deleteManagedProject() {
  const p = managedProject;
  if (!p) return;
  const keepCards = document.querySelector('input[name="project-delete-mode"]:checked').value === "keep";
  const cards = plural(projectTotal(p), "card");
  const question = keepCards
    ? `Delete the project ${p.name}? Its ${cards} stay on the board, without a project.`
    : `Delete the project ${p.name} and its ${cards} on every day? This cannot be undone.`;
  if (!confirm(question)) return;
  try {
    const result = await api("POST", "/api/projects/delete", { name: p.name, keepCards });
    moveProjectKey(p.key, "");
    $("#project-modal").hidden = true;
    setStatus(
      keepCards
        ? `Deleted ${p.name}; its ${plural(result.cards, "card")} have no project now.`
        : `Deleted ${p.name} and its ${plural(result.cards, "card")}.`,
      ""
    );
    await loadSettingsAndBoard();
    await loadHistory(); // a day may be gone
  } catch (err) {
    showProjectError(err.message);
  }
}

// Cards saved into a hidden project leave the board at once; say where they went.
function hiddenNote(cards) {
  // The board's spelling of the project, not what was typed.
  const name = (c) => boardCats.find((b) => b.key === catKey(c.category))?.name || c.category;
  const names = [...new Set(cards.filter(isHiddenCard).map(name))];
  if (!names.length) return "";
  const one = names.length === 1;
  return ` ${names.join(", ")} ${one ? "is" : "are"} hidden; show ${one ? "it" : "them"} again under Hidden projects in the sidebar.`;
}

function projectItem({ name, hue, count, active, idle, title, onClick }) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "nav-item project";
  item.classList.toggle("active", active);
  item.classList.toggle("idle", Boolean(idle));
  item.setAttribute("aria-pressed", String(active));
  item.title = title;

  const dot = document.createElement("span");
  dot.className = hue === undefined ? "project-dot all" : "project-dot";
  if (hue !== undefined) dot.style.setProperty("--cat-h", hue);
  const label = document.createElement("span");
  label.className = "nav-text";
  label.textContent = name;
  const num = document.createElement("span");
  num.className = "nav-count";
  num.textContent = count;
  item.append(dot, label, num);

  item.addEventListener("click", (e) => {
    onClick(e);
    closeMenu();
  });
  return item;
}

// A selection made in the sidebar is an explicit choice, so a single picked
// project replaces whatever the Generate box's project field holds.
function setCategorySelection(keys) {
  selectedCats = keys;
  saveSelectedCats();
  refreshCategories();
  syncAiCategory({ force: true });
  renderBoard(boardCards);
}

// Show only this category, or everything again if it already is the only one.
function selectOnlyCategory(name) {
  const key = catKey(name);
  const only = activeKeys.size === 1 && activeKeys.has(key);
  setCategorySelection(only ? new Set() : new Set([key]));
}

// With exactly one category selected, new AI cards go into it by default: the
// Generate box's category field follows the filter. A board refresh leaves a
// project the user typed alone; `force` (a project picked in the sidebar)
// overwrites it. Clearing the filter only clears a value set by the filter.
let autoAiCategory = "";
function syncAiCategory({ force = false } = {}) {
  const input = $("#ai-category");
  const single = activeKeys.size === 1 ? catName([...activeKeys][0]) : "";
  if ((force && single) || input.value.trim() === "" || input.value === autoAiCategory) {
    input.value = single;
    autoAiCategory = single;
  }
}

// What an empty column says, so a blank board still tells you what to do.
const EMPTY_HINTS = {
  todo: "Nothing to do yet. Write a plan above or add a card.",
  doing: "Drag a card here when you start on it.",
  done: "Finished cards land here.",
};

// --- Tags ------------------------------------------------------------------------
// Short labels inside a project ("H2", "physics"). A tag chip on a card or in
// the sidebar's Tags list filters the board to that tag; again clears it.

let tagFilter = ""; // category-style key of the tag being shown, "" = all
let tagFilterName = "";
const cardTags = (card) => card.tags || [];
const hasTag = (card, key) => cardTags(card).some((t) => catKey(t) === key);

function setTagFilter(tag) {
  const key = catKey(tag);
  tagFilter = key === tagFilter ? "" : key;
  tagFilterName = tagFilter ? tag : "";
  renderBoard(boardCards);
}

// The chip that shows (and clears) the tag filter next to the search box.
function renderTagFilterChip() {
  const chip = $("#tag-filter");
  chip.hidden = !tagFilter;
  $("#tag-filter-name").textContent = tagFilterName;
}

// The sidebar's Tags list: the tags of the cards in view (hidden projects and
// the project filter applied), most used first, with their card counts.
function renderTagList() {
  const counts = new Map();
  for (const card of shownCards()) {
    if (activeKeys.size && !activeKeys.has(catKey(card.category))) continue;
    for (const tag of cardTags(card)) {
      const key = catKey(tag);
      if (!counts.has(key)) counts.set(key, { key, name: tag, count: 0 });
      counts.get(key).count++;
    }
  }
  const tags = [...counts.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, "tr", { numeric: true })
  );
  $("#tag-section").hidden = tags.length === 0 && !tagFilter;
  const list = $("#tag-list");
  list.innerHTML = "";
  for (const tag of tags) {
    const chip = tagChip(tag.name, tag.count);
    chip.addEventListener("click", closeMenu);
    list.appendChild(chip);
  }
}

// A clickable tag; `count` adds the number of cards.
function tagChip(name, count) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "tag-chip";
  const active = catKey(name) === tagFilter;
  chip.classList.toggle("active", active);
  chip.setAttribute("aria-pressed", String(active));
  chip.title = active ? "Show every tag again" : `Show only cards tagged ${name}`;
  chip.textContent = name;
  if (count !== undefined) {
    const num = document.createElement("span");
    num.className = "tag-count";
    num.textContent = count;
    chip.appendChild(num);
  }
  chip.addEventListener("click", () => setTagFilter(name));
  return chip;
}

// One column's cards as the board shows them: hidden projects left out, the
// project and tag filters, the search text (unless `search` is false, also
// matching tags) and the chosen sort applied.
function columnCards(cards, status, { search = true } = {}) {
  const q = search ? catKey(textFilter) : "";
  const inColumn = cards.filter(
    (c) =>
      c.status === status &&
      !isHiddenCard(c) &&
      (activeKeys.size === 0 || activeKeys.has(catKey(c.category))) &&
      (!tagFilter || hasTag(c, tagFilter)) &&
      (!q ||
        catKey(c.title).includes(q) ||
        catKey(c.description).includes(q) ||
        cardTags(c).some((t) => catKey(t).includes(q)))
  );
  if (SORTS[cardSort]) inColumn.sort(SORTS[cardSort]);
  return inColumn;
}

function renderBoard(cards) {
  const filtered = Boolean(textFilter) || activeKeys.size > 0 || Boolean(tagFilter);
  renderTagFilterChip();
  renderTagList();
  for (const status of Object.keys(STATUS_LABELS)) {
    const container = document.querySelector(`.cards[data-status="${status}"]`);
    container.innerHTML = "";
    const inColumn = columnCards(cards, status);
    if (inColumn.length === 0) {
      const hint = document.createElement("p");
      hint.className = "empty-hint";
      hint.textContent = filtered ? "No cards match the filter." : EMPTY_HINTS[status];
      container.appendChild(hint);
    }
    const focus = focusOrder();
    if (groupByProject) {
      for (const group of projectGroups(inColumn)) {
        container.appendChild(renderGroup(status, group, focus));
      }
    } else {
      for (const card of inColumn) container.appendChild(renderCard(card, focus.get(card.id)));
    }
    const count = document.querySelector(`.column-count[data-status="${status}"]`);
    if (count) count.textContent = inColumn.length;
  }
  renderDayHead();
}

// A column's cards split by project, keeping their order inside each group.
// Groups follow the sidebar's (alphabetical) order; cards without a project
// come last.
function projectGroups(cards) {
  const groups = new Map();
  for (const card of cards) {
    const key = catKey(card.category);
    if (!groups.has(key)) groups.set(key, { key, name: card.category || "No project", cards: [] });
    groups.get(key).cards.push(card);
  }
  return [...groups.values()].sort(
    (a, b) => (a.key === "") - (b.key === "") || a.name.localeCompare(b.name, "tr")
  );
}

function renderGroup(status, group, focus) {
  const id = groupId(status, group.key);
  const open = !collapsedGroups.has(id);
  const section = document.createElement("section");
  section.className = "card-group";

  const head = document.createElement("button");
  head.type = "button";
  head.className = "group-head";
  head.setAttribute("aria-expanded", String(open));
  head.title = open ? "Fold this project" : "Unfold this project";
  const chevron = icon("chevron");
  chevron.classList.add("group-chevron");
  const dot = document.createElement("span");
  dot.className = group.key ? "project-dot" : "project-dot all";
  if (group.key) dot.style.setProperty("--cat-h", catHue(group.name));
  const name = document.createElement("span");
  name.className = "group-name";
  name.textContent = group.name;
  const count = document.createElement("span");
  count.className = "group-count";
  count.textContent = group.cards.length;
  head.append(chevron, dot, name, count);
  head.addEventListener("click", () => {
    if (open) collapsedGroups.add(id);
    else collapsedGroups.delete(id);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsedGroups]));
    renderBoard(boardCards);
  });
  section.appendChild(head);

  if (open) {
    const list = document.createElement("div");
    list.className = "group-cards";
    for (const card of group.cards) list.appendChild(renderCard(card, focus.get(card.id)));
    section.appendChild(list);
  }
  return section;
}

// Unfold the group a card sits in, so it can be shown.
function unfoldCardGroup(card) {
  if (!groupByProject || !collapsedGroups.delete(groupId(card.status, catKey(card.category)))) return;
  localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsedGroups]));
  renderBoard(boardCards);
}

// Position (1-based) of each card in today's focus plan, if one is showing.
// Cards of hidden projects are skipped, as in the focus panel.
function focusOrder() {
  const plan = readFocusPlan();
  const order = new Map();
  if (plan && plan.date === currentDate && Array.isArray(plan.focus)) {
    for (const item of plan.focus) {
      const card = boardCards.find((c) => c.id === item.id);
      if (card && isHiddenCard(card)) continue;
      order.set(item.id, order.size + 1);
    }
  }
  return order;
}

// --- Card descriptions -----------------------------------------------------------
// Descriptions use a small, safe subset of Markdown: paragraphs and line
// breaks, "-" / "*" bullet lists, "1." numbered lists, **bold**, *italic*,
// `code` and http(s) links. Everything is built from DOM nodes, never
// innerHTML, so card text can never inject markup.

const INLINE_RE =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;

function appendInline(parent, text) {
  let last = 0;
  for (const m of text.matchAll(INLINE_RE)) {
    if (m.index > last) parent.append(text.slice(last, m.index));
    const token = m[0];
    let node;
    if (token.startsWith("`")) {
      node = document.createElement("code");
      node.textContent = token.slice(1, -1);
    } else if (token.startsWith("**")) {
      node = document.createElement("strong");
      node.textContent = token.slice(2, -2);
    } else if (token.startsWith("*")) {
      node = document.createElement("em");
      node.textContent = token.slice(1, -1);
    } else {
      node = document.createElement("a");
      node.href = token;
      node.textContent = token;
      node.target = "_blank";
      node.rel = "noopener noreferrer";
      node.draggable = false; // dragging the card should not drag the link
    }
    parent.appendChild(node);
    last = m.index + token.length;
  }
  if (last < text.length) parent.append(text.slice(last));
}

function formatText(text) {
  const frag = document.createDocumentFragment();
  let list = null; // the <ul>/<ol> being filled
  let para = null; // the <p> being filled
  for (const line of String(text).split(/\r?\n/)) {
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const tag = bullet ? "UL" : "OL";
      if (!list || list.tagName !== tag) {
        list = document.createElement(tag);
        if (numbered && numbered[1] !== "1") list.start = Number(numbered[1]);
        frag.appendChild(list);
      }
      const li = document.createElement("li");
      appendInline(li, bullet ? bullet[1] : numbered[2]);
      list.appendChild(li);
      para = null;
    } else if (!line.trim()) {
      list = null;
      para = null;
    } else if (list && /^\s{2,}\S/.test(line)) {
      // An indented line continues the last list item.
      list.lastChild.append(" ");
      appendInline(list.lastChild, line.trim());
    } else {
      list = null;
      if (para) para.appendChild(document.createElement("br"));
      else frag.appendChild((para = document.createElement("p")));
      appendInline(para, line);
    }
  }
  return frag;
}

// Cards whose long description the user expanded (until the page reloads).
const expandedIds = new Set();

// Roughly how many lines a description takes on a card (~48 characters a line).
const estimateLines = (text) =>
  String(text)
    .split(/\r?\n/)
    .reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 48)), 0);

// The formatted description, folded to a few lines with Show more/less when long.
function renderDescription(card) {
  const desc = document.createElement("div");
  desc.className = "card-desc";
  desc.appendChild(formatText(card.description));
  if (estimateLines(card.description) <= 5) return [desc];

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "desc-toggle";
  const sync = () => {
    const open = expandedIds.has(card.id);
    desc.classList.toggle("clamped", !open);
    toggle.textContent = open ? "Show less" : "Show more";
    toggle.setAttribute("aria-expanded", String(open));
  };
  toggle.addEventListener("click", () => {
    if (expandedIds.has(card.id)) expandedIds.delete(card.id);
    else expandedIds.add(card.id);
    sync();
  });
  sync();
  return [desc, toggle];
}

function meta(iconName, text, className, title) {
  const el = document.createElement("span");
  el.className = className ? `meta ${className}` : "meta";
  if (iconName) el.appendChild(icon(iconName));
  el.append(text);
  if (title) el.title = title;
  return el;
}

function renderCard(card, focusRank) {
  const el = document.createElement("div");
  el.className = card.status === "done" ? "card done" : "card";
  el.draggable = true;
  el.dataset.id = card.id;
  el.dataset.cat = catKey(card.category);
  el.dataset.priority = card.priority;

  const title = document.createElement("p");
  title.className = "card-title";
  title.textContent = card.title;
  el.appendChild(title);

  if (card.description) el.append(...renderDescription(card));

  const footer = document.createElement("div");
  footer.className = "card-footer";

  const left = document.createElement("div");
  left.className = "card-meta";
  if (focusRank && card.status !== "done") {
    left.appendChild(meta(null, `Focus ${focusRank}`, "focus", "Picked by Plan my day"));
  }
  const pill = document.createElement("span");
  pill.className = `pill ${card.priority}`;
  pill.textContent = PRIORITY_LABELS[card.priority];
  pill.title = `${PRIORITY_LABELS[card.priority]} priority`;
  left.appendChild(pill);
  if (card.category) {
    const cat = document.createElement("button");
    cat.type = "button";
    cat.className = "category-badge";
    cat.textContent = card.category;
    cat.title = "Show only this project";
    paintCategory(cat, card.category);
    cat.addEventListener("click", () => selectOnlyCategory(card.category));
    left.appendChild(cat);
  }
  for (const tag of cardTags(card)) left.appendChild(tagChip(tag));
  if (card.carryCount > 0) {
    // How many days this card has been on the board (first day + carries).
    const days = card.carryCount + 1;
    left.appendChild(
      meta("repeat", `${days}d`, days >= 3 ? "stale" : "", `On the board for ${days} days`)
    );
  }
  // Cards added by hand stand out from the AI ones: a bar on the left edge
  // and a Manual mark.
  if (card.source === "ai") {
    left.appendChild(meta("sparkle", "AI", "", "Created by AI"));
  } else {
    el.classList.add("manual");
    left.appendChild(meta("user", "Manual", "manual", "Added by hand"));
  }
  footer.appendChild(left);

  const actions = document.createElement("div");
  actions.className = "card-actions";
  actions.append(iconButton("pencil", "Edit", () => openCardEditor(card)));
  if (card.status !== "done") {
    const splitBtn = iconButton("split", "Break down into subtasks", () => breakDownCard(card, splitBtn));
    const doneBtn = iconButton("check", "Mark as done", async () => {
      await api("PUT", `/api/cards/${card.id}`, { date: currentDate, status: "done" });
      await loadBoard();
    });
    actions.append(splitBtn, doneBtn);
  }
  actions.append(iconButton("trash", "Delete", () => removeCard(card)));
  footer.appendChild(actions);

  el.appendChild(footer);

  // Clicking anywhere on the card opens the editor; buttons and links keep their own behavior.
  el.addEventListener("click", (e) => {
    if (e.target.closest("button, a")) return;
    openCardEditor(card);
  });

  el.addEventListener("dragstart", () => {
    el.classList.add("dragging");
    window.__draggingId = card.id;
    window.__dropped = false;
  });
  el.addEventListener("dragend", () => {
    el.classList.remove("dragging");
    window.__draggingId = null;
    // Drag was cancelled (no drop): restore the board to its saved order,
    // since dragover may have moved the card around in the DOM.
    if (!window.__dropped) loadBoard();
  });

  return el;
}

// --- Day heading -------------------------------------------------------------

function parseDate(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// "Monday 7 December"; the year only when it is not this year.
function longDate(date) {
  const d = parseDate(date);
  const opts = { weekday: "long", day: "numeric", month: "long" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-GB", opts);
}

// Days between a board date and today (1 = yesterday).
function daysAgo(date) {
  return Math.round((parseDate(todayStr()) - parseDate(date)) / 86400000);
}

function renderDayHead() {
  const isToday = currentDate === todayStr();
  $("#day-title").textContent = isToday ? "Today" : longDate(currentDate);
  document.title = isToday ? "Prompt2Issue" : `${longDate(currentDate)} · Prompt2Issue`;

  // Hidden projects are left out of the counts.
  const shown = shownCards();
  const open = shown.filter((c) => c.status !== "done").length;
  const done = shown.length - open;
  const carried = shown.filter((c) => c.status !== "done" && c.carryCount > 0).length;
  const sub = $("#day-summary");
  sub.textContent = "";
  const parts = [];
  if (isToday) parts.push(longDate(currentDate));
  parts.push(shown.length ? `${open} open, ${done} done` : "No cards yet");
  sub.append(parts.join(" · "));
  if (carried) {
    const span = document.createElement("span");
    span.className = "stale";
    span.textContent = ` · ${carried} carried over`;
    sub.appendChild(span);
  }
  $("#nav-today").classList.toggle("active", isToday);
  renderProjectSummary();
}

// --- Project statistics (all days) ---------------------------------------------

// By category key, from /api/projects: counts, oldestOpenDays, doneThisWeek.
let projectStats = new Map();

// An open card at least this many days old marks the project as lagging.
const STALE_DAYS = 7;

function oldestText(days) {
  if (days === null) return "";
  return days === 0 ? "oldest open card added today" : `oldest open card ${plural(days, "day")} old`;
}

// "33 open · 12 done · oldest open card 14 days old · 3 done this week"
function statsSummary(p) {
  return [
    `${p.todo + p.doing} open`,
    `${p.done} done`,
    oldestText(p.oldestOpenDays),
    `${p.doneThisWeek} done this week`,
  ]
    .filter(Boolean)
    .join(" · ");
}

// With exactly one project selected, a line under the day heading sums the
// project up across all days.
function renderProjectSummary() {
  const line = $("#project-summary");
  const p = activeKeys.size === 1 ? projectStats.get([...activeKeys][0]) : null;
  line.hidden = !p;
  if (!p) return;
  line.textContent = "";
  const dot = document.createElement("span");
  dot.className = "project-dot";
  dot.style.setProperty("--cat-h", catHue(p.name));
  const name = document.createElement("strong");
  name.textContent = p.name;
  line.append(dot, name, ` · all days: ${p.todo + p.doing} open · ${p.done} done`);
  if (p.oldestOpenDays !== null) {
    const oldest = document.createElement("span");
    if (p.oldestOpenDays >= STALE_DAYS) oldest.className = "stale";
    oldest.textContent = ` · ${oldestText(p.oldestOpenDays)}`;
    line.appendChild(oldest);
  }
  line.append(` · ${p.doneThisWeek} done this week`);
}

// --- Drag & drop: reorder within a column and move across columns ------------

// The card (below the pointer) that the dragged card should be inserted before,
// among `others`.
function getDragAfterElement(others, y) {
  let closest = { offset: -Infinity, element: null };
  for (const child of others) {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) closest = { offset, element: child };
  }
  return closest.element;
}

function wireDragAndDrop() {
  document.querySelectorAll(".cards").forEach((zone) => {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("drag-over");
      const dragging = document.querySelector(".card.dragging");
      if (!dragging) return;
      zone.querySelector(".empty-hint")?.remove();
      // Move the card in the DOM as it is dragged, so the user sees the
      // exact spot it will land in — within this column or another one.
      // Grouped by project, a card only moves among its own project's cards
      // (dragging never changes its project); with none in this column it
      // waits at the end.
      let others = [...zone.querySelectorAll(".card:not(.dragging)")];
      if (groupByProject) others = others.filter((c) => c.dataset.cat === dragging.dataset.cat);
      const after = getDragAfterElement(others, e.clientY);
      if (after) after.before(dragging);
      else if (groupByProject && others.length) others.at(-1).after(dragging);
      else zone.appendChild(dragging);
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", async (e) => {
      e.preventDefault();
      zone.classList.remove("drag-over");
      const id = window.__draggingId;
      if (!id) return;
      window.__dropped = true;
      const patch = { date: currentDate, status: zone.dataset.status };
      // A sorted view sets the order itself, so a drop there only changes the
      // column and the saved manual order is left alone.
      if (cardSort === "manual") {
        const dragging = zone.querySelector(".card.dragging");
        // Map the drop spot to a position in the FULL column (a filter or a
        // folded group may be hiding cards): right before the next card next
        // to it, else right after the previous one, else at the end.
        const siblings = dragging ? [...dragging.parentNode.querySelectorAll(":scope > .card")] : [];
        const i = siblings.indexOf(dragging);
        const next = siblings[i + 1];
        const prev = siblings[i - 1];
        const column = boardCards.filter((c) => c.status === zone.dataset.status && c.id !== id);
        const indexOf = (el) => column.findIndex((c) => c.id === el.dataset.id);
        patch.position = next ? indexOf(next) : prev ? indexOf(prev) + 1 : column.length;
      }
      await api("PUT", `/api/cards/${id}`, patch);
      await loadBoard();
    });
  });
}

// --- Manual card add / edit --------------------------------------------------

let editingCardId = null;

// Grow a textarea to fit its text, never below its rows and at most maxHeight;
// past that it scrolls. Only works once the textarea is visible.
function fitTextarea(el, maxHeight = window.innerHeight * 0.5) {
  el.style.height = "auto";
  const min = el.offsetHeight;
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = `${Math.max(min, Math.min(el.scrollHeight + border, Math.floor(maxHeight)))}px`;
}

// The editor's description only grows into the room the modal has left, so
// Save stays in view without scrolling the modal. The modal's max height comes
// from the window size, not its computed 86vh, which can lag behind a resize.
function fitCardDescription() {
  const el = $("#card-description");
  const modal = el.closest(".modal");
  el.style.height = "auto";
  const maxVh = parseFloat(getComputedStyle(modal).getPropertyValue("--max-vh"));
  const modalMax = (window.innerHeight * maxVh) / 100 - (modal.offsetHeight - modal.clientHeight);
  fitTextarea(el, el.offsetHeight + modalMax - modal.scrollHeight);
}

function openCardEditor(card) {
  editingCardId = card ? card.id : null;
  $("#card-modal-title").textContent = card ? "Edit card" : "New card";
  $("#card-title").value = card ? card.title : "";
  $("#card-description").value = card ? card.description : "";
  // A new card goes into the filtered category when exactly one is selected.
  const single = activeKeys.size === 1 ? catName([...activeKeys][0]) : "";
  $("#card-category").value = card ? card.category || "" : single;
  // ...and gets the tag being filtered on, if any.
  $("#card-tags").value = card ? cardTags(card).join(", ") : tagFilterName;
  $("#card-priority").value = card ? card.priority : "medium";
  $("#card-modal").dataset.status = card ? card.status : $("#card-modal").dataset.status || "todo";
  $("#card-modal").hidden = false;
  fitCardDescription();
  $("#card-title").focus();
}

async function saveCardFromEditor() {
  const payload = {
    date: currentDate,
    title: $("#card-title").value.trim(),
    description: $("#card-description").value.trim(),
    category: $("#card-category").value.trim(),
    tags: $("#card-tags").value, // split and cleaned by the server
    priority: $("#card-priority").value,
  };
  if (!payload.title) {
    $("#card-title").focus();
    return;
  }
  if (editingCardId) {
    await api("PUT", `/api/cards/${editingCardId}`, payload);
  } else {
    payload.status = $("#card-modal").dataset.status || "todo";
    await api("POST", "/api/cards", payload);
  }
  $("#card-modal").hidden = true;
  const note = hiddenNote([payload]);
  if (note) setStatus(`Card saved.${note}`, "");
  await loadBoard();
}

// --- Delete with undo ----------------------------------------------------------
// A deleted card leaves the board at once and a toast offers Undo for a few
// seconds; only then is the DELETE sent. Undo just cancels the timer, so the
// card never left the server and comes back with the same id and position.

const UNDO_MS = 5000;
// The card the toast can still bring back: { id, date, timer }.
let pendingDelete = null;
// Cards kept off the board until their DELETE has gone through, so a board
// refresh in the meantime does not show them again.
const hiddenIds = new Set();

function removeCard(card) {
  // Deleting a second card commits the first one right away.
  flushPendingDelete();
  hiddenIds.add(card.id);
  pendingDelete = { id: card.id, date: currentDate, timer: setTimeout(flushPendingDelete, UNDO_MS) };
  $("#undo-text").textContent = `Deleted “${card.title}”`;
  $("#undo-toast").hidden = false;

  boardCards = boardCards.filter((c) => c.id !== card.id);
  refreshCategories();
  renderBoard(boardCards);
  renderFocus();
}

function undoDelete() {
  if (!pendingDelete) return;
  clearTimeout(pendingDelete.timer);
  hiddenIds.delete(pendingDelete.id);
  pendingDelete = null;
  $("#undo-toast").hidden = true;
  loadBoard();
}

async function flushPendingDelete() {
  if (!pendingDelete) return;
  const { id, date, timer } = pendingDelete;
  clearTimeout(timer);
  pendingDelete = null;
  $("#undo-toast").hidden = true;
  try {
    await api("DELETE", `/api/cards/${id}?date=${date}`);
    hiddenIds.delete(id);
  } catch (err) {
    // The card is still saved: show it again and say why.
    hiddenIds.delete(id);
    setStatus(`Could not delete the card: ${err.message}`, "error");
    loadBoard();
  }
}

// Closing or reloading the page while the toast is up still deletes the card.
function flushPendingDeleteOnExit() {
  if (!pendingDelete) return;
  const { id, date, timer } = pendingDelete;
  clearTimeout(timer);
  pendingDelete = null;
  fetch(`/api/cards/${id}?date=${date}`, { method: "DELETE", keepalive: true });
}

// --- AI generation -----------------------------------------------------------

function setStatus(message, kind) {
  const el = $("#ai-status");
  if (!message) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = message;
  el.className = `status ${kind || ""}`;
}

async function generate() {
  const text = $("#plan-input").value.trim();
  if (!text) return;
  // Optional: force every generated card into this category (AI decides if empty).
  const category = $("#ai-category").value.trim();
  const btn = $("#generate-btn");
  btn.disabled = true;
  setStatus("AI is generating cards… (a few seconds)", "loading");
  try {
    // The date lets the server tell the AI which categories this board already uses.
    const { cards } = await api("POST", "/api/generate", {
      text,
      category,
      date: currentDate,
      model: $("#ai-model").value,
    });
    if (!cards.length) {
      setStatus("AI couldn't generate any cards. Try describing your plan more clearly.", "error");
      return;
    }
    if ($("#preview-toggle").checked) {
      openPreview(cards, { clearPlan: true });
      setStatus("", "");
    } else {
      await api("POST", "/api/cards/bulk", { date: currentDate, cards });
      $("#plan-input").value = "";
      setStatus(`${cards.length} card(s) added.${hiddenNote(cards)}`, "");
      await loadBoard();
    }
  } catch (err) {
    setStatus(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

// Ask AI to split one card into concrete subtasks; the suggestions go through
// the same preview modal as plan generation. The original card is kept as is.
async function breakDownCard(card, btn) {
  btn.disabled = true;
  setStatus("AI is breaking the card into steps… (a few seconds)", "loading");
  try {
    const { cards } = await api("POST", "/api/breakdown", {
      title: card.title,
      description: card.description,
      category: card.category,
      tags: cardTags(card),
      model: $("#ai-model").value,
    });
    if (!cards.length) {
      setStatus("AI couldn't break this card down. Try adding more detail to it first.", "error");
      return;
    }
    openPreview(cards);
    setStatus("", "");
  } catch (err) {
    setStatus(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

// --- Preview modal for AI suggestions ---------------------------------------

// clearPlan: wipe the plan textarea after confirming (used by the generate flow).
function openPreview(cards, { clearPlan = false } = {}) {
  const list = $("#preview-list");
  list.innerHTML = "";
  cards.forEach((card) => list.appendChild(renderPreviewItem(card)));
  $("#preview-modal").dataset.clearPlan = clearPlan ? "1" : "";
  $("#preview-modal").hidden = false;
  list.querySelectorAll("textarea").forEach((el) => fitTextarea(el));
}

function renderPreviewItem(card) {
  const item = document.createElement("div");
  item.className = "preview-item";

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.className = "field";
  titleInput.value = card.title;
  titleInput.dataset.field = "title";

  const descInput = document.createElement("textarea");
  descInput.rows = 2;
  descInput.className = "field";
  descInput.value = card.description;
  descInput.dataset.field = "description";
  descInput.addEventListener("input", () => fitTextarea(descInput));

  const footer = document.createElement("div");
  footer.className = "preview-item-footer";

  const categoryInput = document.createElement("input");
  categoryInput.type = "text";
  categoryInput.className = "field";
  categoryInput.value = card.category || "";
  categoryInput.placeholder = "Project";
  categoryInput.dataset.field = "category";

  const tagsInput = document.createElement("input");
  tagsInput.type = "text";
  tagsInput.className = "field";
  tagsInput.value = cardTags(card).join(", ");
  tagsInput.placeholder = "Tags";
  tagsInput.title = "Tags, separated by commas";
  tagsInput.dataset.field = "tags";

  const prioritySelect = document.createElement("select");
  prioritySelect.dataset.field = "priority";
  prioritySelect.className = "field";
  for (const [value, label] of Object.entries(PRIORITY_LABELS)) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    if (value === card.priority) opt.selected = true;
    prioritySelect.appendChild(opt);
  }

  const removeBtn = document.createElement("button");
  removeBtn.className = "preview-remove";
  removeBtn.textContent = "Remove";
  removeBtn.addEventListener("click", () => item.remove());

  footer.append(categoryInput, tagsInput, prioritySelect, removeBtn);
  item.append(titleInput, descInput, footer);
  return item;
}

// Read the (possibly edited) cards back out of the preview DOM.
function collectPreviewCards() {
  return Array.from($("#preview-list").children)
    .map((item) => ({
      title: item.querySelector('[data-field="title"]').value.trim(),
      description: item.querySelector('[data-field="description"]').value.trim(),
      category: item.querySelector('[data-field="category"]').value.trim(),
      tags: item.querySelector('[data-field="tags"]').value, // split by the server
      priority: item.querySelector('[data-field="priority"]').value,
    }))
    .filter((c) => c.title);
}

async function confirmPreview() {
  const cards = collectPreviewCards();
  const modal = $("#preview-modal");
  modal.hidden = true;
  if (!cards.length) return;
  await api("POST", "/api/cards/bulk", { date: currentDate, cards });
  if (modal.dataset.clearPlan) $("#plan-input").value = "";
  setStatus(`${cards.length} card(s) added.${hiddenNote(cards)}`, "");
  await loadBoard();
}

// --- Plan my day (AI focus suggestion) --------------------------------------

// The latest plan is kept in localStorage together with its board date, so it
// survives a reload; it is only shown while that date is on screen.
const FOCUS_KEY = "focusPlan";

function readFocusPlan() {
  try {
    return JSON.parse(localStorage.getItem(FOCUS_KEY));
  } catch {
    return null;
  }
}

// Ask AI which open cards to focus on (only the filtered categories, if any).
// The answer is shown in a small panel; no cards are created or changed.
async function planMyDay() {
  const btn = $("#plan-day-btn");
  btn.disabled = true;
  setStatus("AI is planning your day… (a few seconds)", "loading");
  try {
    const categories = activeCatNames();
    const plan = await api("POST", "/api/plan", {
      date: currentDate,
      categories,
      model: $("#ai-model").value,
    });
    localStorage.setItem(FOCUS_KEY, JSON.stringify({ ...plan, date: currentDate, categories }));
    renderFocus();
    renderBoard(boardCards); // show the focus marks on the cards
    setStatus("", "");
  } catch (err) {
    setStatus(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

function renderFocus() {
  const panel = $("#focus-panel");
  const plan = readFocusPlan();
  if (!plan || plan.date !== currentDate || !Array.isArray(plan.focus)) {
    panel.hidden = true;
    return;
  }
  const scope = plan.categories?.length ? plan.categories.join(", ") : plan.category;
  $("#focus-scope").textContent = scope ? `· ${scope}` : "";
  $("#focus-summary").textContent = plan.summary || "";
  const list = $("#focus-list");
  list.innerHTML = "";
  for (const item of plan.focus) {
    // Use the live card so edits and completions since planning show up.
    const card = boardCards.find((c) => c.id === item.id);
    if (card && isHiddenCard(card)) continue; // its project was hidden since
    const li = document.createElement("li");
    if (!card) li.classList.add("gone");
    else if (card.status === "done") li.classList.add("done");

    const title = document.createElement("button");
    title.type = "button";
    title.className = "focus-title";
    title.textContent = card ? card.title : item.title;
    title.title = card ? "Show this card" : "This card is no longer on the board";
    title.disabled = !card;
    title.addEventListener("click", () => highlightCard(item.id));

    const reason = document.createElement("span");
    reason.className = "focus-reason";
    reason.textContent = item.reason;

    li.append(title, reason);
    list.appendChild(li);
  }
  panel.hidden = false;
}

// Scroll to a card on the current board and flash it. If a filter is hiding
// the card, the filters are cleared first.
function highlightCard(id) {
  const find = () => document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  const card = boardCards.find((c) => c.id === id);
  if (card && !find()) unfoldCardGroup(card);
  let el = find();
  if (!el && boardCards.some((c) => c.id === id)) {
    clearFilters();
    el = find();
  }
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("flash");
  void el.offsetWidth; // restart the animation when flashing the same card again
  el.classList.add("flash");
}

function clearFilters() {
  textFilter = "";
  tagFilter = "";
  tagFilterName = "";
  $("#search-input").value = "";
  $("#search-results").hidden = true;
  setCategorySelection(new Set());
}

// --- Export the day as Markdown ------------------------------------------------

// The day's cards as a Markdown checklist, one heading per column in board
// order: done cards checked, the project in parentheses. The project filter
// and the sort apply, the search text does not. Empty columns are left out.
function dayAsMarkdown() {
  const scope = activeCatNames();
  if (tagFilter) scope.push(`#${tagFilterName}`);
  const lines = [`# ${currentDate}${scope.length ? ` · ${scope.join(", ")}` : ""}`];
  let count = 0;
  for (const [status, label] of Object.entries(STATUS_LABELS)) {
    const cards = columnCards(boardCards, status, { search: false });
    if (!cards.length) continue;
    lines.push("", `## ${label}`);
    for (const card of cards) {
      const title = card.title.replace(/\s+/g, " ").trim();
      const project = card.category ? ` (${card.category})` : "";
      const tags = cardTags(card).map((t) => ` #${t}`).join("");
      lines.push(`- [${status === "done" ? "x" : " "}] ${title}${project}${tags}`);
      count++;
    }
  }
  return { markdown: `${lines.join("\n")}\n`, count };
}

// Copy text to the clipboard. The Clipboard API needs a secure page
// (localhost is one); over plain http on the LAN fall back to execCommand.
async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("The browser blocked copying to the clipboard.");
}

let exportResetTimer = null;

async function exportDay() {
  const btn = $("#export-btn");
  const label = btn.querySelector(".btn-label");
  const { markdown, count } = dayAsMarkdown();
  if (!count) {
    setStatus("There are no cards to copy on this day.", "error");
    return;
  }
  try {
    await copyText(markdown);
  } catch (err) {
    setStatus(`Could not copy: ${err.message}`, "error");
    return;
  }
  // Confirm on the button itself for a moment, then put it back.
  clearTimeout(exportResetTimer);
  btn.querySelector(".icon").replaceWith(icon("check"));
  label.textContent = `Copied ${count} card${count === 1 ? "" : "s"}`;
  exportResetTimer = setTimeout(() => {
    btn.querySelector(".icon").replaceWith(icon("copy"));
    label.textContent = "Copy as Markdown";
  }, 2000);
}

// --- Search across all saved days -------------------------------------------

let searchTimer = null;

// Re-run the all-days search shortly after the user stops typing.
function scheduleDaySearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(searchSavedDays, 200);
}

async function searchSavedDays() {
  const panel = $("#search-results");
  if (!searchAllDays || !textFilter) {
    panel.hidden = true;
    return;
  }
  const query = textFilter;
  // A newer query, or unticking "All days", makes a response stale.
  const stale = () => query !== textFilter || !searchAllDays;
  try {
    const { results, truncated } = await api("GET", `/api/search?q=${encodeURIComponent(query)}`);
    if (!stale()) renderSearchResults(results, truncated);
  } catch (err) {
    if (stale()) return;
    panel.textContent = err.message;
    panel.hidden = false;
  }
}

function renderSearchResults(results, truncated) {
  const panel = $("#search-results");
  panel.innerHTML = "";
  const head = document.createElement("p");
  head.className = "search-results-head";
  head.textContent = results.length
    ? `${results.length}${truncated ? "+" : ""} match${results.length === 1 ? "" : "es"} across saved days`
    : "No matches in saved days.";
  panel.appendChild(head);

  for (const { date, card } of results) {
    if (hiddenIds.has(card.id)) continue; // being deleted
    const row = document.createElement("button");
    row.type = "button";
    row.className = "search-result";
    row.dataset.date = date;
    row.title = "Open this day and show the card";

    const day = document.createElement("span");
    day.className = "sr-date";
    day.textContent = date;
    const status = document.createElement("span");
    status.className = `sr-status ${card.status}`;
    status.textContent = STATUS_LABELS[card.status] || card.status;
    const title = document.createElement("span");
    title.className = "sr-title";
    title.textContent = card.title;
    row.append(day, status, title);
    if (card.category) {
      const cat = document.createElement("span");
      cat.className = "category-badge";
      cat.textContent = card.category;
      paintCategory(cat, card.category);
      row.appendChild(cat);
    }
    row.addEventListener("click", () => jumpToCard(date, card));
    panel.appendChild(row);
  }
  markCurrentDayResults();
  panel.hidden = false;
}

// Mark the search results that belong to the day currently on screen.
function markCurrentDayResults() {
  document
    .querySelectorAll(".search-result")
    .forEach((row) => row.classList.toggle("current", row.dataset.date === currentDate));
}

// Open the day a search result lives in and point at the card.
async function jumpToCard(date, card) {
  // The search text already matches the card; drop a category filter that would hide it.
  if (selectedCats.size && !selectedCats.has(catKey(card.category))) {
    selectedCats = new Set();
    saveSelectedCats();
  }
  if (tagFilter && !hasTag(card, tagFilter)) {
    tagFilter = "";
    tagFilterName = "";
  }
  // Opening a card of a hidden project shows that project again.
  if (isHiddenCard(card)) {
    hiddenCats.delete(catKey(card.category));
    saveHiddenCats();
  }
  currentDate = date;
  $("#date-picker").value = date;
  await loadBoard();
  highlightCard(card.id);
}

// --- History (dated plans) ---------------------------------------------------

const RECENT_DAYS = 7;
let savedDates = [];

async function loadHistory() {
  const { dates } = await api("GET", "/api/dates");
  savedDates = dates;
  renderHistory();
}

// The latest saved days (newest first) as sidebar links; older days are one
// date picker away.
function renderHistory() {
  const list = $("#history-list");
  list.innerHTML = "";
  const today = todayStr();
  const past = savedDates.filter((d) => d < today).slice(0, RECENT_DAYS);
  if (past.length === 0) {
    const none = document.createElement("p");
    none.className = "nav-hint";
    none.textContent = "No earlier days yet.";
    list.appendChild(none);
  }
  for (const date of past) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "nav-item";
    item.classList.toggle("active", date === currentDate);
    item.title = longDate(date);
    const label = document.createElement("span");
    label.className = "nav-text";
    const ago = daysAgo(date);
    label.textContent =
      ago === 1
        ? "Yesterday"
        : parseDate(date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    item.appendChild(label);
    item.addEventListener("click", () => showDate(date));
    list.appendChild(item);
  }
  $("#date-picker").value = currentDate;
}

async function showDate(date) {
  currentDate = date || todayStr();
  $("#date-picker").value = currentDate;
  closeMenu();
  await loadBoard();
}

// --- Phone menu ----------------------------------------------------------------

function openMenu() {
  document.body.classList.add("nav-open");
  $("#scrim").hidden = false;
  $("#menu-btn").setAttribute("aria-expanded", "true");
}

function closeMenu() {
  if (!document.body.classList.contains("nav-open")) return;
  document.body.classList.remove("nav-open");
  $("#scrim").hidden = true;
  $("#menu-btn").setAttribute("aria-expanded", "false");
}

// --- Keyboard shortcuts ----------------------------------------------------------
// n: new card in To do · /: focus the plan box · Esc: close the open dialog
// (or the phone menu). n and / are ignored while typing in a field or with a
// dialog open; Esc always works.

const MODALS = ["#card-modal", "#preview-modal", "#project-modal"];

// Fields where a key press is text, not a shortcut. Checkboxes and buttons
// take no text, so shortcuts still work while one of them has focus.
function isTypingTarget(el) {
  if (!(el instanceof Element)) return false;
  if (el.closest("textarea, select, [contenteditable]:not([contenteditable='false'])")) return true;
  return el.matches("input") && !["checkbox", "radio", "button", "submit", "reset"].includes(el.type);
}

// Hide every open dialog; true if one was open.
function closeModals() {
  let closed = false;
  for (const sel of MODALS) {
    if (!$(sel).hidden) {
      $(sel).hidden = true;
      closed = true;
    }
  }
  return closed;
}

function handleShortcut(e) {
  if (e.isComposing) return;
  if (e.key === "Escape") {
    if (closeModals()) e.preventDefault();
    else closeMenu();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
  if (MODALS.some((sel) => !$(sel).hidden)) return;

  if (e.key === "n" || e.key === "N") {
    e.preventDefault();
    closeMenu();
    $("#card-modal").dataset.status = "todo";
    openCardEditor(null);
  } else if (e.key === "/") {
    e.preventDefault(); // keep the "/" out of the plan box
    closeMenu();
    $("#plan-input").focus();
  }
}

// --- Theme (light / dark) ----------------------------------------------------

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $("#theme-toggle");
  const slot = btn.querySelector(".theme-icon");
  slot.innerHTML = "";
  slot.appendChild(icon(theme === "dark" ? "sun" : "moon"));
  btn.querySelector(".theme-label").textContent = theme === "dark" ? "Light mode" : "Dark mode";
}

function initTheme() {
  // The inline script in <head> already set the theme; mirror it on the button.
  applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  $("#theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    applyTheme(next);
  });
}

// --- Wiring ------------------------------------------------------------------

function init() {
  drawStaticIcons();
  $("#date-picker").value = currentDate;
  initTheme();

  $("#date-picker").addEventListener("change", (e) => showDate(e.target.value));
  $("#nav-today").addEventListener("click", () => showDate(todayStr()));

  $("#menu-btn").addEventListener("click", openMenu);
  $("#menu-close").addEventListener("click", closeMenu);
  $("#scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", handleShortcut);

  $("#search-input").addEventListener("input", (e) => {
    textFilter = e.target.value.trim();
    renderBoard(boardCards);
    scheduleDaySearch();
  });

  $("#search-all-days").addEventListener("change", (e) => {
    searchAllDays = e.target.checked;
    searchSavedDays();
  });

  $("#group-toggle").checked = groupByProject;
  $("#group-toggle").addEventListener("change", (e) => {
    groupByProject = e.target.checked;
    localStorage.setItem(GROUP_KEY, groupByProject ? "1" : "0");
    renderBoard(boardCards);
  });

  $("#sort-select").value = cardSort;
  $("#sort-select").addEventListener("change", (e) => {
    cardSort = e.target.value;
    localStorage.setItem(SORT_KEY, cardSort);
    renderBoard(boardCards);
  });

  const modelSelect = $("#ai-model");
  const savedModel = localStorage.getItem(MODEL_KEY);
  if ([...modelSelect.options].some((o) => o.value === savedModel)) modelSelect.value = savedModel;
  modelSelect.addEventListener("change", () => localStorage.setItem(MODEL_KEY, modelSelect.value));

  $("#generate-btn").addEventListener("click", generate);
  $("#plan-day-btn").addEventListener("click", planMyDay);
  $("#export-btn").addEventListener("click", exportDay);
  $("#focus-close").addEventListener("click", () => {
    localStorage.removeItem(FOCUS_KEY);
    renderFocus();
    renderBoard(boardCards);
  });

  // Enter generates cards right away; Shift+Enter inserts a newline.
  $("#plan-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!$("#generate-btn").disabled) generate();
    }
  });

  document.querySelectorAll(".add-card-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $("#card-modal").dataset.status = btn.dataset.status;
      openCardEditor(null);
    });
  });

  $("#card-description").addEventListener("input", fitCardDescription);
  window.addEventListener("resize", () => {
    if (!$("#card-modal").hidden) fitCardDescription();
  });
  $("#card-save").addEventListener("click", saveCardFromEditor);
  $("#card-cancel").addEventListener("click", () => ($("#card-modal").hidden = true));
  $("#preview-confirm").addEventListener("click", confirmPreview);
  $("#preview-cancel").addEventListener("click", () => ($("#preview-modal").hidden = true));
  $("#undo-btn").addEventListener("click", undoDelete);
  $("#tag-filter").addEventListener("click", () => setTagFilter(tagFilterName));
  $("#project-name").addEventListener("input", updateProjectForm);
  $("#project-name").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !$("#project-rename").disabled) renameManagedProject();
  });
  $("#project-rename").addEventListener("click", renameManagedProject);
  $("#project-delete").addEventListener("click", deleteManagedProject);
  $("#project-cancel").addEventListener("click", () => ($("#project-modal").hidden = true));
  window.addEventListener("pagehide", flushPendingDeleteOnExit);

  // Cards may change outside this tab (e.g. an AI session using the MCP
  // server), so refresh whenever the window comes back into focus.
  window.addEventListener("focus", () => {
    loadSettingsAndBoard();
    loadHistory();
  });

  wireDragAndDrop();
  loadSettingsAndBoard();
  loadHistory();
}

init();
