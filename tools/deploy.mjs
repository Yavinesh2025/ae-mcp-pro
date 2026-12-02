// Release = push to GitHub (origin). Manual approval only:
//   clean tree -> full CI passed for exactly HEAD -> the owner types DEPLOY -> tag deploy-YYYYMMDD-HHMMSS -> push branch + tags.
// Rollback: git checkout <previous deploy tag> -> npm run ci -> npm run deploy (from a branch at that tag).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sh = (c) => execSync(c, { cwd: root, encoding: "utf8" }).trim();
const die = (m) => {
  console.error(`deploy aborted: ${m}`);
  process.exit(1);
};

if (process.argv.includes("--yes")) die("--yes is not supported; deploys need a typed confirmation.");
if (sh("git status --porcelain")) die("working tree is not clean.");
const head = sh("git rev-parse HEAD");
const passFile = path.join(root, ".ci", "last-pass.json");
if (!fs.existsSync(passFile)) die("no CI result - run `npm run ci` first.");
const pass = JSON.parse(fs.readFileSync(passFile, "utf8"));
if (pass.commit !== head || pass.dirty) die(`full CI last passed for ${String(pass.commit).slice(0, 7)}, HEAD is ${head.slice(0, 7)} - run \`npm run ci\`.`);
let remote;
try {
  remote = sh("git remote get-url origin");
} catch {
  die("no 'origin' remote configured.");
}
const branch = sh("git rev-parse --abbrev-ref HEAD");
console.log(`About to push ${branch} @ ${head.slice(0, 7)} (${pass.tools} tools, CI ${pass.live ? "incl. live AE tests" : "static"}) to ${remote}`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await new Promise((r) => rl.question("Type DEPLOY to continue: ", r));
rl.close();
if (answer.trim() !== "DEPLOY") die("not confirmed.");
const d = new Date();
const p = (n) => String(n).padStart(2, "0");
const tag = `deploy-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
sh(`git tag -a ${tag} -m "Deploy ${tag}"`);
console.log(sh(`git push origin ${branch} --follow-tags 2>&1`));
console.log(`\ndeployed ${tag}. Rollback: git checkout <previous deploy-* tag>, npm run ci, npm run deploy.`);
