// Generate docs/TOOLS.md (every tool, grouped by module, with arguments) from the compiled tool definitions.
//   node tools/gen-docs.mjs          write docs/TOOLS.md
//   node tools/gen-docs.mjs --check  fail if docs/TOOLS.md is out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { modules } = await import(pathToFileURL(path.join(root, "build/tools/index.js")).href);

const TITLES = {
  system: "System & scripting", project: "Project & footage", comp: "Compositions", layers: "Layers",
  animation: "Properties, keyframes & expressions", effects: "Effects & presets", text: "Text", shapes: "Shapes & masks",
  render: "Render, export & previews", scene: "3D, markers & audio", workflow: "Workflow, selection & audits",
};

function argType(s) {
  const j = s;
  if (j.anyOf) return j.anyOf.map(argType).join(" \\| ");
  if (j.enum) return j.enum.map((e) => `\`${e}\``).join(" \\| ");
  if (j.type === "array") return `${j.items ? argType(j.items) : "any"}[]`;
  return j.type ?? "any";
}

const total = Object.values(modules).flat().length;
let md = `# Tool reference\n\nAE MCP Pro exposes **${total} tools** in ${Object.keys(modules).length} groups. ` +
  "Generated from the tool definitions by `tools/gen-docs.mjs` - do not edit by hand.\n\n";
md += "Conventions: `comp` = name, 'Folder/Name' path or item id (omit for the active comp) - `layer` = 1-based index, name or {id} - " +
  "property paths like `Transform/Position` or `Effects/Gaussian Blur/Blurriness` - times in seconds, `12f` or `HH:MM:SS:FF` - colors `#RRGGBB`.\n\n";
md += "## Groups\n\n" + Object.entries(modules).map(([m, t]) => `- [${TITLES[m] ?? m}](#${(TITLES[m] ?? m).toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-")}) (${t.length})`).join("\n") + "\n";
for (const [mod, tools] of Object.entries(modules)) {
  md += `\n## ${TITLES[mod] ?? mod}\n`;
  for (const t of tools) {
    md += `\n### \`${t.name}\`${t.readOnly ? " *(read-only)*" : ""}${t.destructive ? " *(destructive)*" : ""}\n\n${t.description}\n`;
    const schema = z.toJSONSchema(z.object(t.input), { unrepresentable: "any" });
    const props = Object.entries(schema.properties ?? {});
    if (props.length) {
      md += "\n| Argument | Type | Required | Description |\n|---|---|---|---|\n";
      for (const [k, v] of props) {
        const desc = String(v.description ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
        md += `| \`${k}\` | ${argType(v)} | ${(schema.required ?? []).includes(k) ? "yes" : ""} | ${desc} |\n`;
      }
    }
  }
}

const out = path.join(root, "docs", "TOOLS.md");
if (process.argv.includes("--check")) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, "utf8").replace(/\r\n/g, "\n") : "";
  if (cur !== md) {
    console.error("docs/TOOLS.md is out of date - run: node tools/gen-docs.mjs");
    process.exit(1);
  }
  console.log("docs/TOOLS.md up to date");
} else {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md, "utf8");
  console.log(`wrote docs/TOOLS.md (${total} tools)`);
}
