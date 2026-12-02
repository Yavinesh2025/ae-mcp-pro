// The MCP server lists every tool with a valid JSON schema, and the tool set meets the project's bar.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../../src/server";
import { allTools, modules } from "../../src/tools/index";

describe("MCP server", () => {
  it("lists every tool over the protocol with an object input schema", async () => {
    const server = createServer();
    const client = new Client({ name: "unit", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const { tools } = await client.listTools();
    expect(tools.length).toBe(allTools.length);
    for (const t of tools) {
      expect(t.inputSchema.type).toBe("object");
      expect(t.description && t.description.length).toBeGreaterThan(20);
    }
    await client.close();
  });

  it("tool names are unique snake_case", () => {
    const names = allTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  it("every module contributes tools", () => {
    for (const [mod, tools] of Object.entries(modules)) expect(tools.length, mod).toBeGreaterThan(0);
  });
});
