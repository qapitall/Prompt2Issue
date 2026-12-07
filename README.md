# <img src="public/favicon.svg" width="28" alt="" align="top" /> Prompt2Issue

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/prompt2issue.svg)](https://www.npmjs.com/package/prompt2issue)
[![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![Prompt2Issue MCP server](https://glama.ai/mcp/servers/qapitall/Prompt2Issue/badges/score.svg)](https://glama.ai/mcp/servers/qapitall/Prompt2Issue)

**A local kanban board your Claude Code sessions can open and close issues on.**

In any repo, tell Claude Code _"open issues for this project: fix the login
bug, write the API docs"_ and the cards appear on your board. Later, ask
_"are this project's issues done?"_ — the session checks each card against the
code and moves the finished ones to Done. Every project lands on the same
board, saved as plain JSON files on your machine.

```bash
npx prompt2issue                 # open the board at http://localhost:5173
npx prompt2issue mcp --install   # let every Claude Code session use it
```

![Demo: a Claude Code session opens three issues on the board; after a commit that fixes two of them, a second session checks the cards against the code and moves the finished ones to Done](docs/mcp-demo.gif)

You can also plan in plain words: write _"today I want to finish the API docs
and fix the login bug"_ and the AI turns it into cards, through the Claude Code
subscription you already have — no API key, no API cost. Or add cards by hand.

![Demo: type a plan, review the AI's cards and their tags, complete one, switch to dark mode, then filter by project and by tag](docs/demo.gif)

> The UI is in English. Write your plan in any language — cards are created in
> that same language (write in Turkish, get Turkish cards).

## Why Prompt2Issue

- **Your AI sessions keep the list.** A built-in MCP server lets Claude Code
  (or Claude Desktop, Cursor, …) open issues for the project it is working on,
  see what's left, and move cards to Done once the work is finished.
- **One board for every repo.** Each project is a category: filter, group, tag
  and hide them, rename or merge them across every day, and see how each one
  is moving along.
- **Plan in words, not forms.** One sentence in, ready-to-use cards out — in
  any language.
- **No API key, no per-call cost.** The AI runs through the Claude Code CLI
  you're already logged into.
- **Local and private.** It runs on `localhost`, and every day is a plain JSON
  file on your own disk. No account, no cloud.
- **Nothing to set up.** No dependencies, no build step — just
  `npx prompt2issue`.
- **Made for daily use.** Unfinished work rolls over to the next day, AI can
  suggest what to focus on, and every past day stays searchable.

## Screenshots

Light and dark themes — switch any time with the toggle at the bottom of the sidebar.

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
npx prompt2issue
```

Then open <http://localhost:5173>. To use another port (5173 is also Vite's
default): `npx prompt2issue --port 5180`.

Prefer a fixed install? `npm install -g prompt2issue`, then run
`prompt2issue`. Or from a clone:

```bash
git clone https://github.com/qapitall/Prompt2Issue.git
cd Prompt2Issue
node server.js
```

The server binds to `127.0.0.1` (your machine only). To reach it from another
device on your network — and only if you understand the implications, since
there is no authentication — start it with the environment variable
`HOST=0.0.0.0`.

## Usage

- **Add a card by hand:** click the `+` in the **To do** column. Cards added
  by hand stand out with a bar on their left edge and a **Manual** mark;
  cards from the AI (or an MCP session) carry an **AI** mark instead.
- **Format descriptions:** a description can hold `-` bullet lists, `1.`
  numbered steps, `**bold**`, `*italic*`, `` `code` `` and links, and is shown
  formatted on the card. A long one folds to a few lines with **Show more**.
- **Generate cards with AI:** type your plan in the top box and click
  **Generate cards**, or just press Enter (Shift+Enter for a newline).
  - With **Preview before adding** checked — the default — you get a preview
    where you can edit, remove, then confirm the suggested cards.
  - Uncheck it to add the generated cards straight to the board.
  - Type a project next to the button to put every generated card in it;
    leave it empty and the AI picks one per card, reusing the projects
    already on your board where they fit.
  - Pick the AI model next to the button: **Haiku** (fast, the default),
    **Sonnet** or **Opus**. The choice is remembered and also used by
    **Break a card into steps** and **Plan my day**.
- **Break a card into steps:** the subtasks button on a card (hover it) asks the AI to split it
  into 2-4 smaller subtasks, shown in the same preview before they are added.
- **Plan your day:** **Plan my day** asks the AI to pick 3-5 of your open cards
  to focus on, in order, with a one-line reason for each. The suggestion appears
  in a small panel and as **Focus 1, 2, …** marks on the cards — no cards are
  created or changed. With a project filter selected, only those projects are
  planned. Click a title to jump to its card.
- **Copy the day as Markdown:** **Copy as Markdown** puts the day's cards on
  the clipboard as a checklist under **To do / In progress / Done** headings,
  in board order, with done cards ticked, the project in parentheses and the
  tags as `#tags` — ready to paste into a standup message or a journal. With a
  project or tag filter on, only those cards are copied.
- **Complete with one click:** the check button on a card marks it as Done.
- **Delete with undo:** the trash button removes a card right away and shows
  an **Undo** button for 5 seconds; Undo brings the card back exactly where
  it was.
- **Move cards:** drag them between the **To do / In progress / Done** columns,
  or reorder them within a column — the order is saved.
- **Sort cards:** the **Sort** menu next to the search box orders every column
  by **Priority** (high first), **Newest first** or **Oldest first** (by when
  the card was created), or back to your **Manual order**. Sorting only changes
  the view; your saved order stays as it is, and while a sort is on, dragging
  moves cards between columns but not within one. The choice is remembered.
- **Filter by project:** every project (a card's category) is listed in the
  sidebar with its own color dot and open-card count. Click one to show only
  that project (click it again for all), or Ctrl+click to combine several;
  clicking a card's project label works the same way. The selection is
  remembered. With a single project selected, a line under the day heading
  sums it up across all days: open and done cards, how old its oldest open
  card is (in amber from a week on) and how many cards were finished this
  week; hovering a project in the sidebar shows the same.
  While a single project is selected, new cards — from the `+`
  button or **Generate cards** — go into it (picking a project fills the
  project field next to **Generate cards**, replacing what was typed there),
  and **Plan my day** only plans the selected projects.
- **Group by project:** tick **Group by project** next to the Sort menu to
  show each column's cards under project headings with their card count
  (cards without a project come last). Click a heading to fold it; folded
  groups and the setting are remembered. While grouped, dragging moves a card
  among its own project's cards — it never changes the card's project.
- **Tags:** give a card short labels inside its project — a milestone or an
  area such as `H2` or `physics` — in the editor's **Tags** field (separated
  by commas). Tags show as `#chips` on the card; click one, or a tag in the
  sidebar's **Tags** list (with card counts), to show only cards with that
  tag, and click it again to clear the filter. The AI suggests tags for new
  cards, reusing the ones already on the board, and subtasks inherit their
  card's tags. A `[H2/physics]` prefix in a title turns into the tags `H2` and
  `physics` when the card is saved; prefixes in existing cards are moved into
  tags once when the server (or the MCP server) starts.
- **Manage a project:** the pencil button next to a project in the sidebar
  shows how many cards it has on how many days, and lets you rename it on
  every day. Type the name of another project to merge the two. You can also
  delete a project everywhere — keeping its cards without a project, or
  deleting them too (asked for confirmation; this cannot be undone).
- **Hide a project:** the eye button next to a project in the sidebar (shown
  on hover) hides it on every day — handy for a project you are not working
  on right now. Its cards stay saved but leave the board, the counts,
  **Copy as Markdown** and **Plan my day**. Hidden projects are listed under
  **Hidden projects** below the list; click one to show it again. Hidden
  projects are saved with the board (`data/settings.json`), so every browser
  shares them and AI sessions see them marked as paused.
- **Find cards:** type in the search box to match card titles, descriptions
  and tags as you type. Tick **All days** to search every saved day as well; click a
  result to open that day with the card highlighted.
- **Carry-over:** when you open a new day, unfinished cards from your most
  recent day move forward automatically. A small **Nd** mark shows how many days
  a card has been on the board (in amber from three days on). Finished cards stay in the day you completed them.
- **History:** the sidebar lists your latest days; **Go to a date** opens any
  other day.

### Keyboard shortcuts

| Key   | Action                                    |
| ----- | ----------------------------------------- |
| `N`   | New card in **To do**                     |
| `/`   | Jump to the plan box                      |
| `Esc` | Close the open dialog (or the phone menu) |

`N` and `/` do nothing while you are typing in a field; `Esc` always works,
even from inside a dialog's field.

## Use it from your AI sessions (MCP)

Prompt2Issue includes a small [MCP](https://modelcontextprotocol.io) server
(`mcp.js`, no dependencies), so an AI coding session can work with your board
directly. In any Claude Code session, say things like _"open issues for this
project"_ or _"are this project's issues done?"_ — the session adds cards to
your board, or checks the open ones against the code and moves the finished
ones to Done.

**Setup (once):**

```bash
npx prompt2issue mcp --install
```

That registers the server for every Claude Code session.
`npx prompt2issue mcp --uninstall` removes it. For other MCP clients (Claude
Desktop, Cursor, …), `npx prompt2issue mcp --config` prints the snippet to
paste into their config. From a clone, use `node mcp.js --install` instead
(and run it again if you move the folder).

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
| `list_categories` | Categories (projects) with their To Do / In Progress / Done counts, hidden ones marked |
| `list_cards` | Cards by category, status (open by default), tag or text, past days included |
| `create_cards` | Opens new issues on today's board, with tags if given |
| `update_card` | Edits a card's title, description, priority, category, tags or status |
| `rename_category` | Renames a category on every day, or merges it into another one |
| `delete_category` | Deletes a category on every day, keeping its cards (or, when asked, deleting them) |
| `move_cards` | Moves cards to another column, e.g. finished issues to Done |

Categories are treated as projects: a session reuses your project's existing
category instead of starting a new one. The MCP server reads and writes the same
`data/` files, so the web app does not need to be running, and an open board
refreshes when you switch back to its tab.

## Data & privacy

Each day is saved as `YYYY-MM-DD.json` in `~/.prompt2issue` — readable JSON
you can back up or edit — so updating the package never touches your board.
Board-wide settings, such as the hidden projects, sit next to them in
`settings.json`. The server prints the folder when it starts. The latest
**Plan my day** suggestion is kept only in your browser's local storage.

A clone that already has a `data/` folder next to the code (from before
1.8.0) keeps using it; `data/` is git-ignored, so your plans are never
committed.

To keep the board in another folder, set `P2I_DATA_DIR` — for both the board
and the MCP server (in an MCP client config, add it under `env`).

## Tech

Zero-dependency Node.js: the built-in `http`, `fs`, and `child_process` modules
serve a static vanilla-JS frontend and a small JSON API, and `mcp.js` speaks
MCP over stdio. No build step. The [Geist](https://github.com/vercel/geist-font)
font is bundled in `public/fonts` under the SIL Open Font License.

## License

[MIT](LICENSE)
