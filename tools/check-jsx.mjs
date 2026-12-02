// Static checks for the ExtendScript sources.
//  1. every jsx file parses as ES3 (ExtendScript is ES3: no let/const/arrows/template strings/trailing commas)
//  2. no modern APIs ExtendScript lacks (Array#forEach/map/filter..., Object.keys, String#trim, JSON.*)
//  3. contract: every TS tool without `local` has a matching AEMCP.register("<name>") handler, no duplicates
//     (needs build/ from `tsc`; skipped with a note when build/ is missing, e.g. in ci:quick before a build)
// Usage: node tools/check-jsx.mjs [--no-contract]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as acorn from "acorn";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const warnings = [];

const files = [];
for (const dir of ["jsx/core", "jsx/modules", "jsx/panel"]) {
  for (const f of fs.readdirSync(path.join(root, dir))) if (f.endsWith(".jsx")) files.push(path.join(dir, f));
}

// Patterns that look fine in modern JS but fail at runtime in ExtendScript.
const FORBIDDEN = [
  // `u.` / `U.` = common local aliases of AEMCP.u (var U = AEMCP.u)
  [/(?<!AEMCP\.u|\bu|\bU)\.forEach\(/, "Array#forEach -> AEMCP.u.each"],
  [/(?<!AEMCP\.u|\bu|\bU)\.map\(/, "Array#map -> AEMCP.u.map"],
  [/(?<!AEMCP\.u|\bu|\bU)\.filter\(/, "Array#filter -> AEMCP.u.filter"],
  [/\.(some|every|reduce|reduceRight|find|findIndex|includes|fill)\(/, "ES5+ Array/String method"],
  [/\bObject\.(keys|assign|create|defineProperty|entries|values|freeze)\(/, "Object.* (ES5+) -> AEMCP.u.keys/extend"],
  [/\bArray\.(isArray|from|of)\(/, "Array.* (ES5+) -> AEMCP.u.isArray"],
  [/(?<!AEMCP\.u|\bu|\bU)\.trim\(\)/, "String#trim -> AEMCP.u.trim"],
  [/\.(startsWith|endsWith|padStart|padEnd|repeat|trimStart|trimEnd)\(/, "ES6 String method"],
  [/(?<![\w.])JSON\.(parse|stringify)\(/, "JSON is not built in -> AEMCP.json.parse/stringify"],
  [/\bDate\.now\(\)/, "Date.now -> new Date().getTime()"],
  [/instanceof\s+(AVItem|Item)\b/, "AVItem/Item are not globals in AE (ReferenceError) -> CompItem/FootageItem/FolderItem"],
  [/^\s*#(include|targetengine|script)/m, "preprocessor directive (bundle is concatenated)"],
];

function stripStringsAndComments(src) {
  // good-enough lexer: blank out string/regex-free comment and string contents so patterns don't match inside them
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/.*$/gm, (m, p) => p + " ".repeat(m.length - p.length))
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => '"' + " ".repeat(Math.max(0, m.length - 2)) + '"');
}

const registered = new Map(); // name -> file
for (const rel of files) {
  const src = fs.readFileSync(path.join(root, rel), "utf8");
  try {
    acorn.parse(src, { ecmaVersion: 3, sourceType: "script", allowReserved: false, locations: true });
  } catch (e) {
    errors.push(`${rel}:${e.loc?.line ?? "?"} ES3 parse error: ${e.message}`);
  }
  src.split("\n").forEach((line, i) => {
    // literal U+2028 etc. break ExtendScript regexes/strings, and editors/tools silently turn \uXXXX into raw chars
    if (/[^\x00-\x7f]/.test(line)) errors.push(`${rel}:${i + 1} non-ASCII character - write it as a \\uXXXX escape`);
  });
  const code = stripStringsAndComments(src);
  code.split("\n").forEach((line, i) => {
    for (const [re, msg] of FORBIDDEN) if (re.test(line)) errors.push(`${rel}:${i + 1} ${msg}: ${line.trim().slice(0, 100)}`);
  });
  for (const m of src.matchAll(/AEMCP\.register\(\s*"([A-Za-z0-9_]+)"/g)) {
    if (registered.has(m[1])) errors.push(`${rel}: handler '${m[1]}' already registered in ${registered.get(m[1])}`);
    registered.set(m[1], rel);
  }
}

// contract check against the compiled tool definitions
const indexJs = path.join(root, "build", "tools", "index.js");
if (!process.argv.includes("--no-contract")) {
  if (!fs.existsSync(indexJs)) {
    warnings.push("build/tools/index.js missing - contract check skipped (run npm run build)");
  } else {
    const { modules } = await import(pathToFileURL(indexJs).href);
    const names = new Set();
    const INTERNAL_OK = new Set(["ping", "list_commands"]);
    for (const [mod, tools] of Object.entries(modules)) {
      for (const t of tools) {
        if (!/^[a-z][a-z0-9_]*$/.test(t.name)) errors.push(`tool '${t.name}' (${mod}): name must be snake_case`);
        if (names.has(t.name)) errors.push(`tool '${t.name}' is defined twice`);
        names.add(t.name);
        if (!t.description || t.description.length < 20) errors.push(`tool '${t.name}' (${mod}): description too short`);
        const cmd = t.command ?? t.name;
        const needsJsx = !t.local || t.command;
        if (needsJsx && !registered.has(cmd)) errors.push(`tool '${t.name}' (${mod}): no AEMCP.register("${cmd}") handler in jsx/`);
      }
    }
    // handlers used by local tools through bridge.call are fine; report the rest as warnings
    const commands = new Set([...Object.values(modules).flat()].map((t) => t.command ?? t.name));
    for (const [name, rel] of registered) {
      if (!commands.has(name) && !INTERNAL_OK.has(name)) warnings.push(`handler '${name}' (${rel}) has no tool definition`);
    }
    console.log(`check-jsx: ${names.size} tools, ${registered.size} handlers`);
  }
}

for (const w of warnings) console.log(`warn  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(`check-jsx: ${files.length} files, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
