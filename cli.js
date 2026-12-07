#!/usr/bin/env node
// Command-line entry point for `npx prompt2issue` and global installs.
//
//   prompt2issue [--port N]          start the board at http://localhost:5173
//   prompt2issue mcp [--install|...] the MCP server and its setup commands

import fs from "node:fs";

const command = process.argv[2];

if (command === "mcp") {
  // mcp.js reads its own option from argv[2], as when run as `node mcp.js`.
  process.argv.splice(2, 1);
  await import("./mcp.js");
} else if (command === "--version" || command === "-v") {
  const pkg = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  console.log(pkg.version);
} else if (command === "--help" || command === "-h") {
  console.log(`Prompt2Issue — a local kanban board your Claude Code sessions can use.

  prompt2issue                  start the board at http://localhost:5173
  prompt2issue --port 5180      start it on another port
  prompt2issue mcp --install    let every Claude Code session use the board
  prompt2issue mcp --uninstall  undo that
  prompt2issue mcp --config     print the config snippet for other MCP clients

The board is saved in ~/.prompt2issue (set P2I_DATA_DIR to use another folder).`);
} else if (!command || command === "--port") {
  await import("./server.js");
} else {
  console.error(`Unknown command "${command}". Try: prompt2issue --help`);
  process.exitCode = 1;
}
