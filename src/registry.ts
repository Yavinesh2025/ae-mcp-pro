import type { ZodRawShape } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Bridge } from "./bridge.js";

export interface ToolContext {
  bridge: Bridge;
}

/**
 * One MCP tool. By default the tool forwards its arguments to the ExtendScript handler
 * registered with the same name (AEMCP.register("<name>", ...)) and returns its result as JSON.
 */
export interface ToolDef {
  /** snake_case, unique across all modules. Also the ExtendScript command name unless `command` is set. */
  name: string;
  /** Short human title. */
  title?: string;
  /** What the tool does, when to use it, and notable argument semantics. The AI reads this. */
  description: string;
  /** zod raw shape of the arguments (e.g. { comp: compRef, name: z.string() }). */
  input: ZodRawShape;
  /** Tool only reads state (no undo group, safe to call freely). */
  readOnly?: boolean;
  /** Tool can delete or overwrite user work. */
  destructive?: boolean;
  /** Bridge timeout for this tool (default 60 s). */
  timeoutMs?: number;
  /** ExtendScript command to call when it differs from `name`. */
  command?: string;
  /** Node-side implementation; when set, no ExtendScript command is called automatically. */
  local?: (args: Record<string, unknown>, ctx: ToolContext) => Promise<CallToolResult>;
  /** Transform the ExtendScript result into MCP content (e.g. return an image). */
  post?: (result: unknown, args: Record<string, unknown>, ctx: ToolContext) => Promise<CallToolResult> | CallToolResult;
}

export function jsonResult(value: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

export function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}
