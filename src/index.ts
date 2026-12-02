#!/usr/bin/env node
/**
 * AE MCP Pro - Model Context Protocol server for Adobe After Effects.
 * `ae-mcp-pro`               start the MCP server on stdio
 * `ae-mcp-pro doctor`        diagnose the AE connection
 * `ae-mcp-pro install-panel` install the bridge panel into AE
 * `ae-mcp-pro list-tools`    print every tool name
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { runCli } from "./cli.js";
import { banner } from "./banner.js";

async function main() {
  const sub = process.argv[2];
  if (sub && !sub.startsWith("-")) {
    process.exitCode = await runCli(sub, process.argv.slice(3));
    return;
  }
  // A person typed `ae-mcp-pro` in a terminal (MCP clients pipe stdin). Greet them on stderr:
  // stdout carries the JSON-RPC protocol and must stay clean.
  if (process.stdin.isTTY) {
    process.stderr.write(
      banner(process.stderr) +
        "\nThis is an MCP server: it waits for an MCP client on stdin. Add it to Claude Code with\n" +
        `  claude mcp add ae-mcp-pro -- node "${process.argv[1]}"\n` +
        "Other commands: ae-mcp-pro doctor | install-panel | list-tools   (Ctrl+C to quit)\n\n",
    );
  }
  const server = createServer();
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
