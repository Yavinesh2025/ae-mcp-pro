// Local CI.
//   node tools/ci.mjs --quick   pre-commit: typecheck, ES3/ASCII lint of jsx, unit tests  (no AE needed)
//   node tools/ci.mjs           full: build, contract check (TS tools <-> JSX handlers), unit tests, docs in sync,
//                               tool-count floor, package contents; writes .ci/last-pass.json for HEAD
//   node tools/ci.mjs --live    full + live end-to-end tests against a running After Effects
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const quick = process.argv.includes("--quick");
const live = process.argv.includes("--live");
const MIN_TOOLS = 150; // project promise: more tools than existing AE MCPs (README says 150+)

const steps = [];
function step(name, cmd) {
  const t0 = Date.now();
  const r = spawnSync(cmd, { cwd: root, shell: true, stdio: "pipe", encoding: "utf8" });
  const ok = r.status === 0;
  steps.push({ name, ok, ms: Date.now() - t0 });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (!ok) {
    console.log((r.stdout || "") + (r.stderr || ""));
    console.log(`\nCI failed at: ${name}`);
    process.exit(1);
  }
  return r.stdout;
}

if (quick) {
  step("typecheck", "npx tsc -p tsconfig.json --noEmit");
  step("jsx lint (ES3, ASCII, no modern APIs)", "node tools/check-jsx.mjs --no-contract");
  step("unit tests", "npx vitest run");
  console.log("\nquick CI passed");
  process.exit(0);
}

step("build (tsc + jsx bundle)", "npm run build");
step("jsx lint + TS/JSX contract", "node tools/check-jsx.mjs");
step("bundle parses as ES3", `node -e "require('acorn').parse(require('fs').readFileSync('build/AE-MCP-Pro-Bridge.jsx','utf8'),{ecmaVersion:3})"`);
step("unit tests", "npx vitest run");
const count = Number(step("tool count", "node build/index.js list-tools").match(/(\d+) tools/)?.[1] ?? 0);
if (count < MIN_TOOLS) {
  console.log(`FAIL  tool count ${count} < ${MIN_TOOLS}`);
  process.exit(1);
}
console.log(`      ${count} tools`);
step("docs/TOOLS.md in sync", "node tools/gen-docs.mjs --check");
step("README tool count in sync", `node -e "const r=require('fs').readFileSync('README.md','utf8'); if(!r.includes('${count} tools')){console.error('README must mention \\'${count} tools\\'');process.exit(1)}"`);
step("no secrets / local paths in tracked files", "node tools/check-repo.mjs");
if (live) step("live end-to-end tests (After Effects)", "node tests/live/run.mjs");

let commit = null;
try {
  commit = execSync("git rev-parse HEAD", { cwd: root, encoding: "utf8" }).trim();
} catch {}
const dirty = execSync("git status --porcelain", { cwd: root, encoding: "utf8" }).trim() !== "";
fs.mkdirSync(path.join(root, ".ci"), { recursive: true });
fs.writeFileSync(
  path.join(root, ".ci", "last-pass.json"),
  JSON.stringify({ commit, dirty, live, tools: count, time: new Date().toISOString(), steps }, null, 2)
);
console.log(`\nfull CI passed for ${commit?.slice(0, 7)}${dirty ? " (working tree dirty - commit, then re-run before deploy)" : ""}`);
