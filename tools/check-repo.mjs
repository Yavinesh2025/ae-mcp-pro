// Guard for a PUBLIC repo: tracked files must not contain secrets, personal emails or this machine's private paths.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = execSync("git ls-files -co --exclude-standard", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
const RULES = [
  [/gh[pousr]_[A-Za-z0-9]{30,}/, "GitHub token"],
  [/sk-[A-Za-z0-9_-]{30,}/, "API key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/[A-Za-z0-9._%+-]+@gmail\.com/i, "personal email"],
  [/C:\\\\?Users\\\\?yavin|\/c\/Users\/yavin|Dropbox BC/i, "local machine path"],
];
const SKIP = new Set(["tools/check-repo.mjs", "package-lock.json", "CLAUDE.md"]);
const bad = [];
for (const f of files) {
  if (SKIP.has(f) || /\.(png|jpg|wav|aep)$/i.test(f) || !fs.existsSync(path.join(root, f))) continue;
  const text = fs.readFileSync(path.join(root, f), "utf8");
  text.split("\n").forEach((line, i) => {
    for (const [re, what] of RULES) if (re.test(line)) bad.push(`${f}:${i + 1} ${what}`);
  });
}
for (const b of bad) console.log(`ERROR ${b}`);
console.log(`check-repo: ${files.length} files, ${bad.length} problems`);
process.exit(bad.length ? 1 : 0);
