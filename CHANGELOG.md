# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.8.1] - 2026-12-07

### Changed
- The README now leads with the MCP workflow: Claude Code sessions open
  issues on the board and later move the finished ones to Done, shown in a
  new demo recorded from real sessions. The npx commands sit right under the
  intro, followed by planning in plain words.

## [1.8.0] - 2026-12-07

### Added
- Published on npm: `npx prompt2issue` starts the board and
  `npx prompt2issue mcp --install` registers the MCP server, no clone needed.
  `prompt2issue --help` lists the commands.
- `--port` option, which works in every shell (`PORT=` still works).

### Changed
- The board is saved in `~/.prompt2issue` by default, so package updates
  never touch it. A clone that already keeps its board in `data/` goes on
  using it, and `P2I_DATA_DIR` still overrides both.
- A port that is already in use (5173 is also Vite's default) now gives a
  short message with the fix instead of a stack trace.
- Registered from npx, the MCP server starts through `npx prompt2issue mcp`
  (via `cmd /c` on Windows) rather than a cache path that can disappear.

## [1.7.0] - 2026-12-07

### Added
- Sort menu next to the search box: order every column by priority, newest
  first or oldest first (by creation time), or keep the manual order. Sorting
  only changes the view and is remembered; while a sort is on, dragging moves
  cards between columns without changing the saved order.
- AI model picker next to **Generate cards**: Haiku (default), Sonnet or Opus.
  The choice is remembered and used for Generate cards, Break down and Plan my
  day. The API endpoints take an optional `model`.
- Undo after deleting a card: the card leaves the board at once and a toast
  offers **Undo** for 5 seconds, which brings it back with the same id and
  position. The card is only deleted when the toast goes away, replacing the
  confirmation dialog.
- **Copy as Markdown** next to Plan my day copies the day's cards as a
  Markdown checklist, grouped by column in board order, done cards ticked and
  the project in parentheses. A project filter limits it to those projects.
- Hide a project: an eye button next to each project in the sidebar hides it
  on every day. Its cards stay saved but leave the board, the counts, Copy as
  Markdown and Plan my day (`/api/plan` takes an optional `exclude` list).
  Hidden projects are listed under a folded **Hidden projects** section,
  where a click shows them again. They are saved with the board in
  `data/settings.json` (`GET`/`PUT /api/settings`), so every browser shares
  them, Plan my day leaves them out on the server, and the MCP
  `list_categories` tool marks them `hidden`. Opening a hidden project's card
  from the all-days search shows the project again.
- Tags: cards can carry up to six short labels inside their project (a
  milestone or area such as `H2`, `physics`), edited in the card editor and
  the AI preview. They show as `#chips`; clicking one, or a tag in the new
  sidebar **Tags** list with card counts, filters the board (also applied to
  Copy as Markdown, which lists them as `#tags` and names the tag filter in
  its heading). Search matches tags. The AI
  suggests tags for generated cards, reusing the board's, and breakdown
  subtasks inherit them. A `[H2/physics]` title prefix becomes the tags `H2`
  and `physics` whenever a card is saved, and existing prefixes are moved into
  tags once when the web or MCP server starts. The MCP tools read and write
  `tags`, and `list_cards` filters by `tag`.
- Project statistics across all days: with one project selected, a line
  under the day heading shows its open and done cards, the age of its oldest
  open card (amber from a week on) and the cards finished this week. The
  sidebar tooltip and the Manage dialog show the same; `GET /api/projects`
  returns `oldestOpenDays` and `doneThisWeek`.
- Manage a project: a pencil button next to each project in the sidebar
  opens a dialog with its card counts across all days. Rename the project on
  every day, or type another project's name to merge the two; delete it on
  every day, keeping its cards without a project or deleting them too.
  Backed by `GET /api/projects` and `POST /api/projects/rename` /
  `POST /api/projects/delete` (cards are kept unless `keepCards: false`),
  and by the new MCP tools `rename_category` and `delete_category`.
- Group by project: a toggle next to the Sort menu shows each column's cards
  under foldable project headings with card counts, in sidebar order with
  cards without a project last. Folded groups and the toggle are remembered.
  Dragging keeps a card among its own project's cards; jumping to a card
  (Plan my day, search) unfolds its group.
- Cards added by hand stand out: a bar on the left edge and a **Manual**
  mark, next to the existing **AI** mark on AI-made cards.
- Formatted card descriptions: bullet and numbered lists, **bold**, *italic*,
  `code` and links are shown formatted on the card (built from DOM nodes, so
  card text cannot inject markup). Long descriptions fold to about five lines
  with Show more / Show less.
- Keyboard shortcuts: `n` opens a new To do card, `/` jumps to the plan box
  and `Esc` closes the open dialog. `n` and `/` are ignored while typing in a
  field; `Esc` always works. Listed in the README.

### Changed
- The AI calls use the Claude Code CLI model aliases (`haiku`, `sonnet`,
  `opus`), so the default is now the latest Haiku instead of a pinned version.

### Fixed
- A card added with `+` now keeps the project chosen in its editor; the server
  used to drop it.
- Picking a project in the sidebar now always fills the project field next to
  **Generate cards**, even when something else was typed there before.

## [1.6.0] - 2026-12-07

### Added
- Plan my day: a new button asks the AI to pick 3-5 open cards to focus on,
  in order, with a short reason for each. The suggestion is shown in a small
  panel above the board and never creates or changes cards. With a category
  filter selected, only that category is planned; clicking a title jumps to
  the card.
- Search across days: tick **All days** next to the search box to search every
  saved day. Results show the date and status, and clicking one opens that day
  with the card highlighted.
- MCP server (`mcp.js`, no dependencies): AI sessions such as Claude Code can
  list categories and cards, open new issues, edit cards and move them between
  columns (for example, mark finished issues as done). `node mcp.js --install`
  registers it for every Claude Code session; `--config` prints the snippet
  for other MCP clients.
- Project filter: every category (project) on the board is listed with its
  own color and open-card count, replacing the category dropdown. Click for
  one project, Ctrl+click to combine several, or click a card's project label.
  The selection is remembered. Each project keeps the same color everywhere,
  derived from its name.
- With one category selected, new cards from `+` and **Generate cards** go into
  it, and **Plan my day** plans only the selected categories.
- `P2I_DATA_DIR` keeps the board in another folder.
- The board refreshes when its tab regains focus, so changes made through the
  MCP server show up.

### Changed
- New interface: a sidebar holds today, the project filter (with open-card
  counts) and the latest days; the board gets a day heading with open/done
  counts. The look is calmer and neutral — colour is kept for project dots,
  priority and the day's focus — and the dark theme uses soft greys.
- Card actions are outline icons instead of emoji, shown when you hover a card
  (always visible on touch screens). Cards picked by **Plan my day** carry a
  **Focus N** mark.
- The Geist font ships with the app (`public/fonts`, SIL Open Font License),
  so the page loads no outside resources.
- Works on phones: the sidebar folds into a menu and the board stacks.
- When AI picks categories, it reuses the ones already on the board instead of
  inventing near-duplicates, and is no longer limited to one lowercase word.
- README: one-line pitch, badges, a short "Why" list, MCP setup, and the new
  features.

### Fixed
- Case-insensitive matching treated capital "I" as the Turkish dotless "ı",
  so "Issue" did not match "issue" in search or category names. Dotted and
  dotless i are now treated the same.

## [1.5.0] - 2026-07-13

### Added
- Break a card into steps: a new 🧩 button asks the AI to split one card into
  2-4 smaller subtasks, which go through the usual preview before being added.
  Subtasks inherit the parent card's category.
- Search the board: a search box next to the category filter narrows all three
  columns as you type, matching card titles and descriptions (case-insensitive,
  Turkish dotted/dotless i handled). Works together with the category filter.
  Thanks [@a7hu-15](https://github.com/a7hu-15) for the contribution!

### Fixed
- A leftover Turkish "Kaldır" label on the preview modal's remove button is
  now "Remove", matching the English UI.

## [1.4.0] - 2026-07-09

### Added
- Pick a category for AI-generated cards: type it next to the Generate button
  (with suggestions from the board) and every generated card lands in it;
  leave it empty and the AI picks per card, as before.
- Column headers show how many cards are in each column.

### Changed
- Categories are case-insensitive: "Oyun" and "oyun" are the same category.
  New cards reuse the existing casing, and the filter matches regardless of
  case (Turkish dotted/dotless i handled correctly).
- Clicking anywhere on a card opens the editor (buttons keep their own actions).

## [1.3.0] - 2026-07-08

### Added
- One-click complete: every card now has a ✓ button that marks it as Done
  without dragging. Thanks [@Piyush180](https://github.com/Piyush180) for the
  project's first external contribution!
- A P2I icon, used as the favicon and in the README.

### Changed
- Pressing Enter in the plan box generates cards right away; use Shift+Enter
  for a newline.

## [1.2.0] - 2026-07-04

### Added
- Drag-and-drop reordering: cards can be reordered within a column and dropped
  at an exact position in another column. The order is saved and survives reloads.
- Card categories: type a free-text category when adding or editing a card,
  filter the board by category, and AI-generated cards get a category assigned
  automatically (editable in the preview).

### Fixed
- AI generation could return prose instead of JSON (and act on local files).
  The Claude CLI is now invoked as a pure text transformer: proper system
  prompt, all tools disabled, and a neutral working directory.

## [1.1.0] - 2026-06-25

### Added
- Dark mode toggle with saved preference.
- Screenshots and repository links in the README / package metadata.

## [1.0.0] - 2026-06-25

### Added
- Initial release: local kanban board (To Do / In Progress / Done) with one
  JSON file per day, automatic carry-over of unfinished cards, manual card
  editing, and AI card generation from plain-language plans via the Claude
  Code CLI.

[Unreleased]: https://github.com/qapitall/Prompt2Issue/compare/v1.8.1...HEAD
[1.8.1]: https://github.com/qapitall/Prompt2Issue/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/qapitall/Prompt2Issue/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/qapitall/Prompt2Issue/releases/tag/v1.0.0
