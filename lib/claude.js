// AI bridge: turn a plain-language daily plan into kanban cards by invoking the
// local Claude Code CLI in headless print mode. This uses the user's existing
// Claude Code subscription session — no API key and no per-call API billing.

import { spawn } from "node:child_process";
import os from "node:os";

// Models the user can pick for the AI actions, as Claude Code CLI aliases: the
// CLI resolves each one to the latest model of that family. Haiku is the
// default since this is a fast, well-bounded structuring task. Anything else
// a client sends falls back to the default.
export const MODELS = ["haiku", "sonnet", "opus"];
export const DEFAULT_MODEL = "haiku";
const resolveModel = (model) => (MODELS.includes(model) ? model : DEFAULT_MODEL);

const GENERATE_PROMPT = `You convert a person's plain-language daily plan into kanban cards.
Rules:
- Output ONLY a JSON array, nothing else. No prose, no markdown fences.
- Each item: {"title": string, "description": string, "priority": "high"|"medium"|"low", "category": string, "tags": string[]}.
- Keep titles short and actionable. Write a one-sentence description.
- Infer priority from urgency/impact words (bugs, deadlines => high).
- category: a short name for the project or area the task belongs to (e.g. "work", "bug", "personal"). Use the same category for related tasks.
- tags: 0 to 3 short labels without spaces for the milestone, area or kind of work inside the project (e.g. "H2", "backend", "docs"). Use [] when nothing fits; never put tags in the title.
- Preserve the input language in the card text (e.g. answer in Turkish if the plan is Turkish).`;

const BREAKDOWN_PROMPT = `You split one kanban card (a task) into smaller subtask cards.
Rules:
- Output ONLY a JSON array, nothing else. No prose, no markdown fences.
- 2 to 4 items. Each item: {"title": string, "description": string, "priority": "high"|"medium"|"low"}.
- Together the subtasks should cover the whole original task; each one is a single concrete step.
- Keep titles short and actionable. Write a one-sentence description.
- Preserve the input language in the card text (e.g. answer in Turkish if the card is Turkish).`;

const PLAN_PROMPT = `You help a person decide what to focus on today, given their open kanban cards.
Rules:
- Output ONLY a JSON object, nothing else. No prose, no markdown fences.
- Shape: {"summary": string, "focus": [{"card": number, "reason": string}]}.
- "card" is the number of a card from the input list. Pick 3 to 5 cards (fewer if there are fewer), in the order they should be worked on.
- Favor work already in progress, high priority, and cards carried over for many days, but keep the set realistic for one day.
- "reason": one short sentence on why this card is in today's focus at this position.
- "summary": one or two sentences describing the overall focus of the day.
- Write in the same language as the cards (e.g. Turkish if the cards are Turkish).`;

// Remove ```json ... ``` fences a model might wrap output in, just in case.
function stripFences(text) {
  return text
    .replace(/^\s*```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

function runClaude(systemPrompt, inputText, model) {
  return new Promise((resolve, reject) => {
    // Run as a pure text transformer: the instructions go in as the system
    // prompt, the plan text as the (stdin) prompt, and all tools are disabled
    // so the CLI cannot act on the project. cwd is a neutral directory so no
    // project context (CLAUDE.md, permissions) leaks into the call.
    const child = spawn(
      "claude",
      [
        "-p",
        "--output-format", "json",
        "--model", resolveModel(model),
        "--system-prompt", systemPrompt,
        "--tools", "",
      ],
      { stdio: ["pipe", "pipe", "pipe"], cwd: os.tmpdir() }
    );

    let stdout = "";
    let stderr = "";

    child.on("error", (err) => {
      // Most commonly ENOENT: the `claude` binary is not on PATH.
      reject(
        new Error(
          `Could not run the "claude" CLI (${err.code || err.message}). ` +
            `Make sure Claude Code is installed and you are logged in.`
        )
      );
    });

    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));

    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`claude exited with code ${code}: ${stderr.trim() || "unknown error"}`));
        return;
      }
      resolve(stdout);
    });

    child.stdin.write(inputText);
    child.stdin.end();
  });
}

// Run the CLI and parse the model's JSON answer.
async function requestJson(systemPrompt, inputText, invalidMessage, model) {
  const raw = await runClaude(systemPrompt, inputText, model);

  // The CLI wraps everything in an envelope; the model's answer is in `result`.
  let envelope;
  try {
    envelope = JSON.parse(raw);
  } catch {
    throw new Error("Could not parse the Claude CLI response envelope.");
  }
  if (envelope.is_error) {
    throw new Error(`Claude reported an error: ${envelope.result || "unknown"}`);
  }

  try {
    return JSON.parse(stripFences(String(envelope.result ?? "")));
  } catch {
    throw new Error(invalidMessage);
  }
}

// Run the CLI and parse the model's answer into a raw array of card objects.
async function requestCards(systemPrompt, inputText, model) {
  const cards = await requestJson(
    systemPrompt,
    inputText,
    "Claude did not return valid JSON cards. Try rephrasing your plan.",
    model
  );
  if (!Array.isArray(cards)) {
    throw new Error("Expected a JSON array of cards from Claude.");
  }
  return cards;
}

// Returns an array of { title, description, category, priority } card
// suggestions. A non-empty `category` overrides whatever the model suggested,
// so a user-chosen category is applied deterministically. Otherwise the model
// is shown the board's `existingCategories` (usually projects) so it files
// cards under them instead of inventing near-duplicates. `model` is one of
// MODELS (default Haiku), here and in the other AI actions below.
export async function generateCards(planText, category = "", existingCategories = [], model, existingTags = []) {
  let prompt = GENERATE_PROMPT;
  if (!category && existingCategories.length) {
    prompt += `
- Categories already on the board: ${existingCategories.map((c) => JSON.stringify(c)).join(", ")}. When a task belongs to one of them, use that exact spelling. Create a new category only when none of them fits.`;
  }
  if (existingTags.length) {
    prompt += `
- Tags already on the board: ${existingTags.map((t) => JSON.stringify(t)).join(", ")}. Reuse their exact spelling when they fit.`;
  }
  const cards = await requestCards(prompt, planText, model);

  // Keep only the fields we trust; the store assigns id/status/createdAt.
  return cards
    .filter((c) => c && (c.title || c.description))
    .map((c) => ({
      title: String(c.title || "").trim(),
      description: String(c.description || "").trim(),
      category: category || String(c.category || "").trim(),
      priority: ["high", "medium", "low"].includes(c.priority) ? c.priority : "medium",
      // Cleaned up for good when the card is saved (lib/store.js).
      tags: Array.isArray(c.tags) ? c.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 3) : [],
    }));
}

// Returns 2-4 subtask suggestions for a single card. The parent's category and
// tags are applied to every subtask so they stay grouped with the original.
export async function breakdownCard(title, description = "", category = "", model, tags = []) {
  const input = description ? `${title}\n\n${description}` : title;
  const cards = await requestCards(BREAKDOWN_PROMPT, input, model);

  return cards
    .filter((c) => c && (c.title || c.description))
    .slice(0, 4)
    .map((c) => ({
      title: String(c.title || "").trim(),
      description: String(c.description || "").trim(),
      category,
      tags,
      priority: ["high", "medium", "low"].includes(c.priority) ? c.priority : "medium",
    }));
}

// One open card as a numbered line of the planning prompt, e.g.
// "3. [in progress] [high] Fix login bug — Users get logged out (category: work; on the board for 4 days)"
function describeCard(card, n) {
  const status = card.status === "doing" ? "in progress" : "to do";
  let line = `${n}. [${status}] [${card.priority}] ${card.title}`;
  const description = String(card.description || "").replace(/\s+/g, " ").trim();
  if (description) line += ` — ${description.slice(0, 200)}`;
  const meta = [];
  if (card.category) meta.push(`category: ${card.category}`);
  if (card.tags?.length) meta.push(`tags: ${card.tags.join(", ")}`);
  const days = (card.carryCount || 0) + 1;
  if (days > 1) meta.push(`on the board for ${days} days`);
  if (meta.length) line += ` (${meta.join("; ")})`;
  return line;
}

// Ask the AI which of the given open cards to focus on today, in order.
// Returns { summary, focus: [{ id, title, reason }] }. Nothing is saved: the
// model refers to cards by their number in the list, mapped back to ids here
// so it can never invent or alter a card.
export async function planDay(cards, model) {
  const input = cards.map((c, i) => describeCard(c, i + 1)).join("\n");
  const answer = await requestJson(
    PLAN_PROMPT,
    input,
    "Claude did not return a valid plan. Please try again.",
    model
  );

  const focus = [];
  const seen = new Set();
  for (const item of Array.isArray(answer?.focus) ? answer.focus : []) {
    const card = cards[Number(item?.card) - 1];
    if (!card || seen.has(card.id)) continue;
    seen.add(card.id);
    focus.push({ id: card.id, title: card.title, reason: String(item.reason || "").trim() });
    if (focus.length === 5) break;
  }
  if (!focus.length) throw new Error("Claude could not put together a plan. Please try again.");
  return { summary: String(answer?.summary || "").trim(), focus };
}
