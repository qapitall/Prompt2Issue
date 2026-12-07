# <img src="public/favicon.svg" width="28" alt="" align="top" /> Prompt2Issue

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**A local AI todo board: describe your day in plain words and get kanban cards —
powered by the Claude Code subscription you already have, with no API key and
no API cost.**

Write something like _"today I want to finish the API docs and fix the login
bug"_, and Prompt2Issue creates kanban cards for it. You can also add and edit
cards by hand. Each day's plan is saved so you can look back.

> The UI is in English. Write your plan in any language — cards are created in
> that same language (write in Turkish, get Turkish cards).

## Why Prompt2Issue

- **Plan in words, not forms.** One sentence in, a ready-to-use board out — in
  any language.
- **No API key, no per-call cost.** The AI runs through the Claude Code CLI
  you're already logged into.
- **Local and private.** It runs on `localhost`, and every day is a plain JSON
  file on your own disk.
- **Nothing to install.** No npm dependencies, no build step — just
  `node server.js`.
- **Made for daily use.** Unfinished work rolls over to the next day, AI can
  suggest what to focus on, and every past day stays searchable.
- **Works with your AI sessions.** A built-in MCP server lets any Claude Code
  session open issues on your board — and move them to Done once the work is
  finished.

## Screenshots

Light and dark themes — switch any time with the toggle in the top-right corner.

| Dark | Light |
| --- | --- |
| ![Dark theme](docs/screenshot-dark.png) | ![Light theme](docs/screenshot-light.png) |

## How it works

The AI feature runs through the **Claude Code CLI** in headless mode
(`claude -p`) using **your existing Claude Code subscription session** on your
machine. That means:

- **No API key and no per-call API billing** — it uses the subscription you're
  already logged into.
- **Everything stays local.** The app runs on `localhost`, and your plans are
  stored as plain JSON files on your own disk. Nothing is sent to any server
  other than the Claude request the CLI already makes.

Because it relies on your local, logged-in Claude Code session, Prompt2Issue is
designed to run **on your own machine**, not as a public website.

## Prerequisites

- **Node.js 18+**
- **[Claude Code](https://claude.com/claude-code) installed and logged in.**
  Verify with:

  ```bash
  claude --version   # should print a version
  claude -p "say hi" # should respond (confirms you are logged in)
  ```

No npm dependencies are required.

## Install & run

```bash
git clone https://github.com/qapitall/Prompt2Issue.git
cd Prompt2Issue
node server.js
```

Then open <http://localhost:5173>.

To use a different port: `PORT=8080 node server.js`.

The server binds to `127.0.0.1` (your machine only). To reach it from another
device on your network — and only if you understand the implications, since
there is no authentication — start it with `HOST=0.0.0.0 node server.js`.

## Usage

- **Add a card by hand:** click the `+` in the **To Do** column.
- **Generate cards with AI:** type your plan in the top box and click
  **Generate cards**, or just press Enter (Shift+Enter for a newline).
  - With **Preview before adding** checked — the default — you get a preview
    where you can edit, remove, then confirm the suggested cards.
  - Uncheck it to add the generated cards straight to the board.
  - Type a category next to the button to put every generated card in it;
    leave it empty and the AI picks one per card, reusing the categories
    already on your board where they fit.
- **Break a card into steps:** the 🧩 button on a card asks the AI to split it
  into 2-4 smaller subtasks, shown in the same preview before they are added.
- **Plan your day:** **Plan my day** asks the AI to pick 3-5 of your open cards
  to focus on, in order, with a one-line reason for each. The suggestion appears
  in a small panel — no cards are created or changed. With a category filter
  selected, only those categories are planned. Click a title to jump to its card.
- **Complete with one click:** the ✓ button marks a card as Done.
- **Move cards:** drag them between the **To Do / In Progress / Done** columns,
  or reorder them within a column — the order is saved.
- **Filter by category:** each category (for example, a project) gets a chip
  above the board with its own color and open-card count. Click a chip to show
  only that category (click it again for all), or Ctrl+click to combine
  several; clicking a card's category badge works the same way. The selection
  is remembered. While a single category is selected, new cards — from the `+`
  button or **Generate cards** — go into it, and **Plan my day** only plans
  the selected categories.
- **Find cards:** type in the search box to match card titles and descriptions
  as you type. Tick **All days** to search every saved day as well; click a
  result to open that day with the card highlighted.
- **Carry-over:** when you open a new day, unfinished cards from your most
  recent day move forward automatically. A **↻ Nd** badge shows how many days a
  card has been on the board. Finished cards stay in the day you completed them.
- **History:** pick a date or use the **Past days…** dropdown to revisit a
  previous day's plan.

## Use it from your AI sessions (MCP)

Prompt2Issue includes a small [MCP](https://modelcontextprotocol.io) server
(`mcp.js`, no dependencies), so an AI coding session can work with your board
directly. In any Claude Code session, say things like _"open issues for this
project"_ or _"are this project's issues done?"_ — the session adds cards to
your board, or checks the open ones against the code and moves the finished
ones to Done.

**Setup (once):** from the Prompt2Issue folder, run

```bash
node mcp.js --install
```

That registers the server for every Claude Code session, with the right path
filled in. Run it again if you move the folder; `node mcp.js --uninstall`
removes it. For other MCP clients (Claude Desktop, Cursor, …),
`node mcp.js --config` prints the snippet to paste into their config.

**Usage:** open a new Claude Code session in any project and just ask — in any
language:

- _"Open issues for this project: fix the login bug, write the API docs."_
- _"What's left on this project?"_
- _"Are this project's issues done? Move the finished ones to Done."_
- _"Mark the login bug as in progress."_

The session uses the project's folder name to find its category on the board,
and asks before moving cards it is not sure about. Claude Code asks for
permission the first time each tool runs; pick "don't ask again", or allow them
all at once by adding `"mcp__prompt2issue"` to `permissions.allow` in your
Claude Code settings.

| Tool | What it does |
| --- | --- |
| `list_categories` | Categories (projects) with their To Do / In Progress / Done counts |
| `list_cards` | Cards by category, status (open by default) or text, past days included |
| `create_cards` | Opens new issues on today's board |
| `update_card` | Edits a card's title, description, priority, category or status |
| `move_cards` | Moves cards to another column, e.g. finished issues to Done |

Categories are treated as projects: a session reuses your project's existing
category instead of starting a new one. The MCP server reads and writes the same
`data/` files, so the web app does not need to be running, and an open board
refreshes when you switch back to its tab.

## Data & privacy

Each day is saved to `data/YYYY-MM-DD.json` in the project folder — readable
JSON you can back up or edit. The `data/` directory is git-ignored, so your
personal plans are never committed. The latest **Plan my day** suggestion is
kept only in your browser's local storage.

To keep the board in another folder, set `P2I_DATA_DIR` — for both
`node server.js` and `mcp.js` (in an MCP client config, add it under `env`).

## Tech

Zero-dependency Node.js: the built-in `http`, `fs`, and `child_process` modules
serve a static vanilla-JS frontend and a small JSON API, and `mcp.js` speaks
MCP over stdio. No build step.

## License

[MIT](LICENSE)
