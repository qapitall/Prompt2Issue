// Frontend logic for Prompt2Issue. Vanilla JS, no build step.
// UI strings, code and comments are English.

const STATUS_LABELS = { todo: "To Do", doing: "In Progress", done: "Done" };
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
let selectedCats = loadSelectedCats();
let activeKeys = new Set();
let boardCats = [];
// When true, the search box also looks through every saved day.
let searchAllDays = false;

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

// --- Board loading & rendering ----------------------------------------------

async function loadBoard() {
  const data = await api("GET", `/api/board?date=${currentDate}`);
  boardCards = data.cards || [];
  refreshCategories();
  renderBoard(boardCards);
  renderFocus();
  markCurrentDayResults();
}

// --- Categories --------------------------------------------------------------

function loadSelectedCats() {
  try {
    const saved = JSON.parse(localStorage.getItem(CATEGORY_FILTER_KEY));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function saveSelectedCats() {
  localStorage.setItem(CATEGORY_FILTER_KEY, JSON.stringify([...selectedCats]));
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
// casing, with open/done counts) and the active filter, then redraw the chips.
function refreshCategories() {
  const byKey = new Map();
  for (const c of boardCards) {
    if (!c.category) continue;
    const key = catKey(c.category);
    if (!byKey.has(key)) byKey.set(key, { key, name: c.category, open: 0, done: 0 });
    byKey.get(key)[c.status === "done" ? "done" : "open"]++;
  }
  boardCats = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "tr"));
  activeKeys = new Set(boardCats.map((c) => c.key).filter((k) => selectedCats.has(k)));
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

function renderCategoryChips() {
  const wrap = $("#category-chips");
  wrap.innerHTML = "";

  const all = document.createElement("button");
  all.type = "button";
  all.className = "chip chip-all";
  all.classList.toggle("active", activeKeys.size === 0);
  all.textContent = "All";
  all.title = "Show every category";
  all.addEventListener("click", () => setCategorySelection(new Set()));
  wrap.appendChild(all);

  for (const cat of boardCats) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.classList.toggle("active", activeKeys.has(cat.key));
    chip.classList.toggle("idle", cat.open === 0);
    paintCategory(chip, cat.name);
    chip.title = `${cat.open} open, ${cat.done} done. Click to show only this category; Ctrl+click to add it to the selection.`;

    const dot = document.createElement("span");
    dot.className = "chip-dot";
    const name = document.createElement("span");
    name.textContent = cat.name;
    const count = document.createElement("span");
    count.className = "chip-count";
    count.textContent = cat.open;
    chip.append(dot, name, count);

    chip.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        const next = new Set(activeKeys);
        if (next.has(cat.key)) next.delete(cat.key);
        else next.add(cat.key);
        setCategorySelection(next);
      } else {
        selectOnlyCategory(cat.name);
      }
    });
    wrap.appendChild(chip);
  }
}

function setCategorySelection(keys) {
  selectedCats = keys;
  saveSelectedCats();
  refreshCategories();
  renderBoard(boardCards);
}

// Show only this category, or everything again if it already is the only one.
function selectOnlyCategory(name) {
  const key = catKey(name);
  const only = activeKeys.size === 1 && activeKeys.has(key);
  setCategorySelection(only ? new Set() : new Set([key]));
}

// With exactly one category selected, new AI cards go into it by default: the
// Generate box's category field follows the filter, unless the user typed
// something else into it.
let autoAiCategory = "";
function syncAiCategory() {
  const input = $("#ai-category");
  const single = activeKeys.size === 1 ? catName([...activeKeys][0]) : "";
  if (input.value.trim() === "" || input.value === autoAiCategory) {
    input.value = single;
    autoAiCategory = single;
  }
}

function renderBoard(cards) {
  const q = catKey(textFilter);
  for (const status of Object.keys(STATUS_LABELS)) {
    const container = document.querySelector(`.cards[data-status="${status}"]`);
    container.innerHTML = "";
    const inColumn = cards.filter(
      (c) =>
        c.status === status &&
        (activeKeys.size === 0 || activeKeys.has(catKey(c.category))) &&
        (!q || catKey(c.title).includes(q) || catKey(c.description).includes(q))
    );
    if (inColumn.length === 0) {
      const hint = document.createElement("div");
      hint.className = "empty-hint";
      hint.textContent = "—";
      container.appendChild(hint);
    }
    for (const card of inColumn) container.appendChild(renderCard(card));
    const count = document.querySelector(`.column-count[data-status="${status}"]`);
    if (count) count.textContent = inColumn.length;
  }
}

function renderCard(card) {
  const el = document.createElement("div");
  el.className = "card";
  el.draggable = true;
  el.dataset.id = card.id;
  el.dataset.priority = card.priority;

  const title = document.createElement("p");
  title.className = "card-title";
  title.textContent = card.title;
  el.appendChild(title);

  if (card.description) {
    const desc = document.createElement("p");
    desc.className = "card-desc";
    desc.textContent = card.description;
    el.appendChild(desc);
  }

  const footer = document.createElement("div");
  footer.className = "card-footer";

  const left = document.createElement("div");
  const badge = document.createElement("span");
  badge.className = `badge ${card.priority}`;
  badge.textContent = PRIORITY_LABELS[card.priority];
  left.appendChild(badge);
  if (card.category) {
    const cat = document.createElement("button");
    cat.type = "button";
    cat.className = "category-badge";
    cat.textContent = card.category;
    cat.title = "Show only this category";
    paintCategory(cat, card.category);
    cat.addEventListener("click", () => selectOnlyCategory(card.category));
    left.appendChild(cat);
  }
  if (card.carryCount > 0) {
    // Show how many days this card has been on the board (first day + carries).
    const carry = document.createElement("span");
    carry.className = "carry-badge";
    carry.textContent = `↻ ${card.carryCount + 1}d`;
    carry.title = `Carried over for ${card.carryCount + 1} days`;
    left.appendChild(carry);
  }
  if (card.source === "ai") {
    const tag = document.createElement("span");
    tag.className = "source-tag";
    tag.textContent = " 🤖";
    tag.title = "Created by AI";
    left.appendChild(tag);
  }
  footer.appendChild(left);

  const actions = document.createElement("div");
  actions.className = "card-actions";
  const editBtn = document.createElement("button");
  editBtn.textContent = "✏️";
  editBtn.title = "Edit";
  editBtn.addEventListener("click", () => openCardEditor(card));
  const delBtn = document.createElement("button");
  delBtn.textContent = "🗑️";
  delBtn.title = "Delete";
  delBtn.addEventListener("click", () => removeCard(card.id));
  actions.append(editBtn);
  if (card.status !== "done") {
    const splitBtn = document.createElement("button");
    splitBtn.textContent = "🧩";
    splitBtn.title = "Break down into subtasks";
    splitBtn.addEventListener("click", () => breakDownCard(card, splitBtn));
    const doneBtn = document.createElement("button");
    doneBtn.textContent = "✓";
    doneBtn.title = "Mark as Done";
    doneBtn.addEventListener("click", async () => {
      await api("PUT", `/api/cards/${card.id}`, { date: currentDate, status: "done" });
      await loadBoard();
    });
    actions.append(splitBtn, doneBtn);
  }
  actions.append(delBtn);
  footer.appendChild(actions);

  el.appendChild(footer);

  // Clicking anywhere on the card opens the editor; action buttons keep their own behavior.
  el.addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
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

// --- Drag & drop: reorder within a column and move across columns ------------

// The card (below the pointer) that the dragged card should be inserted before.
function getDragAfterElement(zone, y) {
  const others = [...zone.querySelectorAll(".card:not(.dragging)")];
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
      const after = getDragAfterElement(zone, e.clientY);
      if (after) zone.insertBefore(dragging, after);
      else zone.appendChild(dragging);
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", async (e) => {
      e.preventDefault();
      zone.classList.remove("drag-over");
      const id = window.__draggingId;
      if (!id) return;
      window.__dropped = true;
      const dragging = zone.querySelector(".card.dragging");
      // Map the drop spot to a position in the FULL column (a category filter
      // may be hiding cards): insert before the next visible card, or at the end.
      const visible = dragging ? [...zone.querySelectorAll(".card")] : [];
      const next = visible[visible.indexOf(dragging) + 1];
      const column = boardCards.filter((c) => c.status === zone.dataset.status && c.id !== id);
      const position = next ? column.findIndex((c) => c.id === next.dataset.id) : column.length;
      await api("PUT", `/api/cards/${id}`, {
        date: currentDate,
        status: zone.dataset.status,
        position,
      });
      await loadBoard();
    });
  });
}

// --- Manual card add / edit --------------------------------------------------

let editingCardId = null;

function openCardEditor(card) {
  editingCardId = card ? card.id : null;
  $("#card-modal-title").textContent = card ? "Edit card" : "New card";
  $("#card-title").value = card ? card.title : "";
  $("#card-description").value = card ? card.description : "";
  // A new card goes into the filtered category when exactly one is selected.
  const single = activeKeys.size === 1 ? catName([...activeKeys][0]) : "";
  $("#card-category").value = card ? card.category || "" : single;
  $("#card-priority").value = card ? card.priority : "medium";
  $("#card-modal").dataset.status = card ? card.status : $("#card-modal").dataset.status || "todo";
  $("#card-modal").hidden = false;
  $("#card-title").focus();
}

async function saveCardFromEditor() {
  const payload = {
    date: currentDate,
    title: $("#card-title").value.trim(),
    description: $("#card-description").value.trim(),
    category: $("#card-category").value.trim(),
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
  await loadBoard();
}

async function removeCard(id) {
  if (!confirm("Delete this card?")) return;
  await api("DELETE", `/api/cards/${id}?date=${currentDate}`);
  await loadBoard();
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
    const { cards } = await api("POST", "/api/generate", { text, category, date: currentDate });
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
      setStatus(`${cards.length} card(s) added.`, "");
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
}

function renderPreviewItem(card) {
  const item = document.createElement("div");
  item.className = "preview-item";

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.value = card.title;
  titleInput.dataset.field = "title";

  const descInput = document.createElement("textarea");
  descInput.rows = 2;
  descInput.value = card.description;
  descInput.dataset.field = "description";

  const footer = document.createElement("div");
  footer.className = "preview-item-footer";

  const categoryInput = document.createElement("input");
  categoryInput.type = "text";
  categoryInput.value = card.category || "";
  categoryInput.placeholder = "Category";
  categoryInput.dataset.field = "category";

  const prioritySelect = document.createElement("select");
  prioritySelect.dataset.field = "priority";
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

  footer.append(categoryInput, prioritySelect, removeBtn);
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
  setStatus(`${cards.length} card(s) added.`, "");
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
    const plan = await api("POST", "/api/plan", { date: currentDate, categories });
    localStorage.setItem(FOCUS_KEY, JSON.stringify({ ...plan, date: currentDate, categories }));
    renderFocus();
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
  $("#search-input").value = "";
  $("#search-results").hidden = true;
  setCategorySelection(new Set());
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
  currentDate = date;
  $("#date-picker").value = date;
  await loadBoard();
  highlightCard(card.id);
}

// --- History (dated plans) ---------------------------------------------------

async function loadHistory() {
  const { dates } = await api("GET", "/api/dates");
  const select = $("#history-select");
  select.innerHTML = '<option value="">Past days…</option>';
  for (const date of dates) {
    const opt = document.createElement("option");
    opt.value = date;
    opt.textContent = date;
    select.appendChild(opt);
  }
}

// --- Theme (light / dark) ----------------------------------------------------

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = $("#theme-toggle");
  btn.textContent = theme === "dark" ? "☀️" : "🌙";
  btn.title = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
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
  $("#date-picker").value = currentDate;
  initTheme();

  $("#date-picker").addEventListener("change", async (e) => {
    currentDate = e.target.value || todayStr();
    await loadBoard();
  });

  $("#history-select").addEventListener("change", async (e) => {
    if (!e.target.value) return;
    currentDate = e.target.value;
    $("#date-picker").value = currentDate;
    await loadBoard();
  });

  $("#search-input").addEventListener("input", (e) => {
    textFilter = e.target.value.trim();
    renderBoard(boardCards);
    scheduleDaySearch();
  });

  $("#search-all-days").addEventListener("change", (e) => {
    searchAllDays = e.target.checked;
    searchSavedDays();
  });

  $("#generate-btn").addEventListener("click", generate);
  $("#plan-day-btn").addEventListener("click", planMyDay);
  $("#focus-close").addEventListener("click", () => {
    localStorage.removeItem(FOCUS_KEY);
    renderFocus();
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

  $("#card-save").addEventListener("click", saveCardFromEditor);
  $("#card-cancel").addEventListener("click", () => ($("#card-modal").hidden = true));
  $("#preview-confirm").addEventListener("click", confirmPreview);
  $("#preview-cancel").addEventListener("click", () => ($("#preview-modal").hidden = true));

  // Cards may change outside this tab (e.g. an AI session using the MCP
  // server), so refresh whenever the window comes back into focus.
  window.addEventListener("focus", () => {
    loadBoard();
    loadHistory();
  });

  wireDragAndDrop();
  loadBoard();
  loadHistory();
}

init();
