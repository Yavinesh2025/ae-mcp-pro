// Publish to npm. Manual approval only, same gates as deploy.mjs:
//   logged in -> clean tree -> HEAD already on origin (npm == GitHub) -> full CI incl. live AE tests passed for
//   exactly HEAD -> this version not yet on npm -> the owner types PUBLISH -> npm publish -> tag v<version> + push it.
// npm itself asks for a one-time password here if the account has 2FA, so run this in a real terminal.
// A wrong release: `npm deprecate ae-mcp-pro@<v> "<why>"` (unpublish is only allowed for 72 h and blocks the version forever).
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sh = (c) => execSync(c, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const die = (m) => {
  console.error(`publish aborted: ${m}`);
  process.exit(1);
};
if (process.argv.includes("--yes")) die("--yes is not supported; publishing needs a typed confirmation.");

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
let user;
try { user = sh("npm whoami"); } catch { die("not logged in to npm. Run `npm login` first."); }
if (sh("git status --porcelain")) die("working tree is not clean. Commit first.");
const head = sh("git rev-parse HEAD");
sh("git fetch -q origin");
const onOrigin = sh(`git branch -r --contains ${head}`);
if (!onOrigin) die("HEAD is not on GitHub yet. Run `npm run deploy` first so npm and GitHub ship the same code.");
const tag = `v${pkg.version}`;
let taggedCommit;
try { taggedCommit = sh(`git rev-parse --verify --quiet "refs/tags/${tag}^{commit}"`); } catch { /* A first publication may create its own tag. */ }
if (taggedCommit && taggedCommit !== head) die(`${tag} already points to a different commit.`);
const passFile = path.join(root, ".ci", "last-pass.json");
const pass = fs.existsSync(passFile) ? JSON.parse(fs.readFileSync(passFile, "utf8")) : null;
if (!pass || pass.commit !== head || pass.dirty) die("full CI has not passed for HEAD. Run `npm run ci -- --live`.");
if (!pass.live) die("the CI pass for HEAD did not include the live After Effects tests. Run `npm run ci -- --live`.");
let published = "";
try { published = sh(`npm view ${pkg.name}@${pkg.version} version`); } catch { /* 404 = not published yet */ }
if (published) die(`${pkg.name}@${pkg.version} is already on npm. Bump "version" in package.json and src/server.ts.`);

console.log(`About to publish ${pkg.name}@${pkg.version} as npm user "${user}" from ${head.slice(0, 7)} (${pass.tools} tools, live CI passed).`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const answer = await new Promise((r) => rl.question("Type PUBLISH to continue: ", r));
rl.close();
if (answer.trim() !== "PUBLISH") die("not confirmed.");

// inherit stdio so npm can prompt for a 2FA one-time password; prepublishOnly re-runs the static CI.
const r = spawnSync("npm", ["publish"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
if (r.status !== 0) die(`npm publish exited with ${r.status}.`);
if (!taggedCommit) sh(`git tag -a ${tag} -m "npm ${pkg.name}@${pkg.version}"`);
console.log(sh(`git push origin ${tag} 2>&1`));
console.log(`\npublished ${pkg.name}@${pkg.version} (tag ${tag}). https://www.npmjs.com/package/${pkg.name}`);
