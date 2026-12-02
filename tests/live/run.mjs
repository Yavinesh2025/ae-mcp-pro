// End-to-end live test: starts the real MCP server (build/index.js) over stdio with the official MCP client,
// then calls every case in tests/live/cases/<module>.mjs against the running After Effects.
//
//   node tests/live/run.mjs [module ...]      (default: all modules)
//
// Case file format (default export = array, run in order):
//   { tool: "create_comp", args: {...}, expect?: (result) => true | string, expectError?: true, save?: "key" }
//   - result = parsed JSON text content of the tool (or { image: true, mimeType, bytes, text } for image results)
//   - expect returns true/undefined for pass, or a string describing the failure
//   - args may be a function (vars) => args, where vars holds results stored with `save`
// The runner starts from a fresh, unsaved project and refuses to run if the open project has unsaved changes to a file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ORDER = ["system", "project", "comp", "layers", "animation", "effects", "text", "shapes", "scene", "render", "workflow"];
const only = process.argv.slice(2);
const mods = (only.length ? only : ORDER).filter((m) => fs.existsSync(path.join(root, "tests/live/cases", `${m}.mjs`)));

const client = new Client({ name: "ae-mcp-pro-live-test", version: "1.0.0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "build", "index.js")], stderr: "inherit" }));

const { tools } = await client.listTools();
console.log(`server lists ${tools.length} tools`);

function parse(res) {
  const img = res.content?.find((c) => c.type === "image");
  const txt = res.content?.find((c) => c.type === "text")?.text;
  if (img) return { image: true, mimeType: img.mimeType, bytes: Buffer.from(img.data, "base64").length, text: txt };
  try { return JSON.parse(txt); } catch { return txt; }
}
async function call(name, args) {
  return client.callTool({ name, arguments: args }, undefined, { timeout: 600_000 });
}

// fresh project (guard: never discard a saved project's unsaved changes)
const info = parse(await call("get_app_info", {}));
// Projects the tests themselves saved under build-dev/ (e.g. render/project cases) may be discarded; anything else may not.
const testOwned = (f) => path.resolve(f).toLowerCase().startsWith(path.join(root, "build-dev").toLowerCase() + path.sep);
if (info?.project?.file && info.project.dirty && !testOwned(info.project.file)) {
  console.error(`Refusing to run: '${info.project.file}' has unsaved changes. Save or close it first.`);
  process.exit(2);
}
await call("run_script", { code: "app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); app.newProject(); 'fresh'" });

const outDir = path.join(root, "tests/live/out");
fs.mkdirSync(outDir, { recursive: true });
const vars = {};
const report = [];
let pass = 0, fail = 0;
for (const m of mods) {
  const { default: cases } = await import(pathToFileURL(path.join(root, "tests/live/cases", `${m}.mjs`)).href);
  console.log(`\n== ${m} (${cases.length} cases)`);
  for (const c of cases) {
    const args = typeof c.args === "function" ? c.args(vars) : (c.args ?? {});
    const t0 = Date.now();
    let ok = false, detail = "", result;
    try {
      const res = await call(c.tool, args);
      result = parse(res);
      if (c.expectError) {
        ok = !!res.isError;
        detail = ok ? "" : "expected an error";
      } else if (res.isError) {
        detail = typeof result === "string" ? result : JSON.stringify(result);
      } else {
        const v = c.expect ? c.expect(result, vars) : true;
        ok = v === true || v === undefined;
        detail = ok ? "" : String(v);
      }
      if (ok && c.save) vars[c.save] = result;
    } catch (e) {
      detail = e.message;
    }
    ok ? pass++ : fail++;
    const ms = Date.now() - t0;
    console.log(`${ok ? "PASS" : "FAIL"} ${c.tool}${c.name ? ` (${c.name})` : ""} ${ms}ms${detail ? `  -> ${detail.slice(0, 300)}` : ""}`);
    report.push({ module: m, tool: c.tool, name: c.name, ok, ms, detail });
  }
}
const covered = new Set(report.map((r) => r.tool));
const untested = tools.map((t) => t.name).filter((n) => !covered.has(n));
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ pass, fail, untested, report }, null, 2));
console.log(`\n${pass} passed, ${fail} failed; ${covered.size}/${tools.length} tools exercised` +
  (untested.length ? `\nnot exercised: ${untested.join(", ")}` : ""));
await client.close();
process.exit(fail ? 1 : 0);
