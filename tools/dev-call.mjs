// Developer helper: live-test ONE module's ExtendScript handlers in the running After Effects,
// without a full build and without touching other modules (safe while several modules are edited at once).
//
//   node tools/dev-call.mjs <module> <command> [jsonArgs | @args.json]
//   node tools/dev-call.mjs <module> @steps.json        # steps = [{ "command": "...", "args": {...} }, ...]
//
// It bundles jsx/core/*.jsx + jsx/modules/system.jsx + jsx/modules/<module>.jsx into build-dev/<module>.jsx,
// then runs the command(s) through the direct transport (AfterFX.exe -r) and prints each JSON response.
// Requires build/bridge.js (npm run build once) and AE running with script file access enabled.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as acorn from "acorn";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [mod, a1, a2] = process.argv.slice(2);
if (!mod || !a1) {
  console.log("usage: node tools/dev-call.mjs <module> <command> [jsonArgs|@file]  |  <module> @steps.json");
  process.exit(2);
}
const readArg = (s) => (s?.startsWith("@") ? fs.readFileSync(s.slice(1), "utf8") : s);

const parts = [
  ...fs.readdirSync(path.join(root, "jsx/core")).filter((f) => f.endsWith(".jsx")).sort().map((f) => `jsx/core/${f}`),
  "jsx/modules/system.jsx",
  ...(mod === "system" ? [] : [`jsx/modules/${mod}.jsx`]),
];
let lib = "";
for (const p of parts) {
  const src = fs.readFileSync(path.join(root, p), "utf8");
  try {
    acorn.parse(src, { ecmaVersion: 3 });
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: { message: `${p}: ES3 parse error: ${e.message}` } }));
    process.exit(1);
  }
  lib += `\n/* ${p} */\n${src}\n`;
}
const devDir = path.join(root, "build-dev");
fs.mkdirSync(devDir, { recursive: true });
const libPath = path.join(devDir, `${mod}.jsx`);
if (!fs.existsSync(libPath) || fs.readFileSync(libPath, "utf8") !== lib) fs.writeFileSync(libPath, lib, "utf8");

const { Bridge } = await import(pathToFileURL(path.join(root, "build", "bridge.js")).href);
const bridge = new Bridge({ mode: "direct", libPath });

let steps;
if (a1.startsWith("@") && !a2) steps = JSON.parse(readArg(a1));
else steps = [{ command: a1, args: a2 ? JSON.parse(readArg(a2)) : {} }];

let failed = 0;
for (const s of steps) {
  const r = await bridge.call(s.command, s.args ?? {}, { timeoutMs: s.timeoutMs ?? 120_000 });
  if (!r.ok) failed++;
  console.log(`--- ${s.command} ${r.ok ? "OK" : "ERROR"} (${r.ms ?? "?"} ms)`);
  console.log(JSON.stringify(r.ok ? r.result : r.error, null, 1).slice(0, 4000));
}
process.exit(failed ? 1 : 0);
