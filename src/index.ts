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

async function main() {
  const sub = process.argv[2];
  if (sub && !sub.startsWith("-")) {
    process.exitCode = await runCli(sub, process.argv.slice(3));
    return;
  }
  const server = createServer();
  await server.connect(new StdioServerTransport());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
