import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Bridge } from "./bridge.js";
import { allTools } from "./tools/index.js";
import { errorResult, jsonResult, type ToolDef } from "./registry.js";

export const VERSION = "1.0.0";

export function createServer(bridge = new Bridge()): McpServer {
  const server = new McpServer(
    { name: "ae-mcp-pro", version: VERSION },
    {
      instructions:
        "Controls Adobe After Effects. Start with bridge_status if unsure AE is reachable. References: comp = name or item id " +
        "(omit for the active comp); layer = 1-based index, name or {id}; property paths like 'Transform/Position' or " +
        "'Effects/Gaussian Blur/Blurriness'; times in seconds or '12f' / 'HH:MM:SS:FF'; colors '#RRGGBB'. Every mutating call " +
        "is one undo step in AE. Use 'batch' to run many commands in one step, 'preview_frame' to see the result, and " +
        "'run_script' for anything not covered.",
    }
  );
  const ctx = { bridge };
  const seen = new Set<string>();
  for (const t of allTools) {
    if (seen.has(t.name)) throw new Error(`Duplicate tool name: ${t.name}`);
    seen.add(t.name);
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: t.input,
        annotations: {
          title: t.title,
          readOnlyHint: t.readOnly ?? false,
          destructiveHint: t.destructive ?? false,
          openWorldHint: false,
        },
      },
      (async (args: Record<string, unknown>) => runTool(t, args ?? {}, ctx)) as never
    );
  }
  return server;
}

export async function runTool(t: ToolDef, args: Record<string, unknown>, ctx: { bridge: Bridge }): Promise<CallToolResult> {
  try {
    if (t.local) return await t.local(args, ctx);
    const r = await ctx.bridge.call(t.command ?? t.name, args, { timeoutMs: t.timeoutMs });
    if (!r.ok) return errorResult(`${t.name} failed: ${r.error?.message ?? "unknown error"}`);
    if (t.post) return await t.post(r.result, args, ctx);
    return jsonResult(r.result);
  } catch (e) {
    return errorResult(`${t.name} failed: ${(e as Error).message}`);
  }
}
