import fs from "node:fs";
import path from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait until a file exists and its size has stopped changing (AE writes PNGs asynchronously). */
export async function waitForFile(file: string, timeoutMs = 30_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  let last = -1;
  let stable = 0;
  while (Date.now() < deadline) {
    try {
      const size = fs.statSync(file).size;
      if (size > 0 && size === last) {
        if (++stable >= 2) return true;
      } else {
        stable = 0;
      }
      last = size;
    } catch {
      // not there yet
    }
    await sleep(60);
  }
  return false;
}

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };

/** Read an image file and return it as MCP image content, plus an optional JSON text block. */
export function imageFileResult(file: string, extra?: unknown): CallToolResult {
  const data = fs.readFileSync(file).toString("base64");
  const mimeType = MIME[path.extname(file).toLowerCase()] ?? "image/png";
  const content: CallToolResult["content"] = [{ type: "image", data, mimeType }];
  if (extra !== undefined) content.push({ type: "text", text: JSON.stringify(extra, null, 2) });
  return { content };
}
