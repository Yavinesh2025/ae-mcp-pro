```text
█   █  ███  █   █ ███ █   █ █████  ████ █   █
 █ █  █   █ █   █  █  ██  █ █     █     █   █
  █   █████ █   █  █  █ █ █ ████   ███  █████
  █   █   █  █ █   █  █  ██ █         █ █   █
  █   █   █   █   ███ █   █ █████ ████  █   █
```

# AE MCP Pro — Adobe After Effects MCP server

Automate motion graphics in your local copy of **Adobe After Effects** with Claude, Codex, or another Model Context
Protocol (MCP) client that supports stdio. Ask it to build a composition, animate text and shape layers with keyframes,
apply effects, and return a rendered frame to your chat so you can review the result.

The server exposes **216 tools** in 11 groups, including tools to run your own ExtendScript.

[Install](#install) · [Example prompts](#examples-what-you-can-ask) · [Tool and argument reference](https://github.com/Yavinesh2025/ae-mcp-pro/blob/main/docs/TOOLS.md) · [Official MCP Registry](https://registry.modelcontextprotocol.io/?q=io.github.Yavinesh2025%2Fae-mcp-pro)

| Group | Tools | Highlights |
|---|---:|---|
| System & scripting | 7 | connection status, launch AE, raw ExtendScript, `batch` many commands in one undo step |
| Project & footage | 27 | import files/sequences, folders, interpret footage, proxies, replace/relink, reduce/consolidate, collect files |
| Compositions | 17 | presets (1080p, 4K, social), precompose, deep duplicate, resize/crop with layers, nested flowchart |
| Layers | 37 | solids/nulls/adjustment, parenting, switches, track mattes, split/trim/time-remap, align/distribute/sequence |
| Properties, keyframes & expressions | 26 | any property by path, keyframes with easing, quick animations, wiggle/loop, link properties, bake expressions |
| Effects & presets | 17 | apply any of AE's effects by name, edit params, copy effects, `.ffx` presets, 18 one-call looks, layer styles |
| Text | 18 | point/paragraph text, fonts, styles, animators and 9 text animation presets, text on path, text to shapes |
| Shapes & masks | 18 | rect/ellipse/star/path shapes, fills/strokes, 9 shape modifiers, **SVG import**, draw-on, masks, mask→shape |
| Render, export & previews | 14 | **frame previews returned as images**, contact sheets, render queue, background `aerender` jobs, Media Encoder |
| 3D, markers & audio | 19 | cameras (focal-length presets, DOF), lights, materials, camera rigs/orbits, markers, audio fades, **beat detection** |
| Workflow, selection & audits | 16 | undo/redo, menu commands, project health report, expression errors, batch rename, organize, Essential Graphics, MOGRT |

## Why another After Effects MCP?

- Turn an SVG into editable shape layers, detect beats in audio, orbit a camera, or find expression errors in one tool call.
- Review individual frames with `preview_frame` or compare several frames in a contact sheet with `preview_frames`.
- Use `batch` to apply a sequence of edits in one round trip and undo the changes in a single step inside After Effects.
- Address layers by name, index, or ID and properties by display name, match name, or paths such as `Effects/Glow/Glow Radius`.
- `new_project` and `open_project` check for unsaved changes before replacing a project. The server flags destructive tools for the client.

## Requirements

- Adobe After Effects 2024 or newer. The December 2, 2026 live test run on **After Effects 26.5 (2026), Windows 11**
  passed all **459 cases**, exercising **213 of the 216 tools**. The macOS `osascript` transport awaits live verification.
- Node.js 18+.
- In After Effects, open **Preferences › Scripting & Expressions** and enable **Allow Scripts to Write Files and Access Network**.

## Install

List the tools from any terminal with Node.js installed using the [npm package](https://www.npmjs.com/package/ae-mcp-pro).

```bash
npx -y ae-mcp-pro@1.0.0 list-tools
```

To use the GitHub release with the client commands below, substitute the [release tarball URL](https://github.com/Yavinesh2025/ae-mcp-pro/releases/download/v1.0.0/ae-mcp-pro-1.0.0.tgz) for `ae-mcp-pro@1.0.0`. You can also [build from source](#from-source).

**Claude Code**

```bash
claude mcp add ae-mcp-pro -- npx -y ae-mcp-pro@1.0.0
```

**Codex CLI**

```bash
codex mcp add ae-mcp-pro -- npx -y ae-mcp-pro@1.0.0
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "ae-mcp-pro": {
      "command": "npx",
      "args": ["-y", "ae-mcp-pro@1.0.0"]
    }
  }
}
```

Start After Effects and run `npx -y ae-mcp-pro@1.0.0 doctor` to check the connection.

### From source

```bash
git clone https://github.com/Yavinesh2025/ae-mcp-pro.git
cd ae-mcp-pro
npm ci
npm run build
node build/index.js list-tools
```

Configure your MCP client to run `node` with the absolute path to `build/index.js` as its argument. For example,
replace the quoted path in this Claude Code command with the one on your machine.

```bash
claude mcp add ae-mcp-pro -- node "/path/to/ae-mcp-pro/build/index.js"
```

### Optional: the bridge panel (faster)

Direct mode works out of the box. For the panel, either:

- run `npx -y ae-mcp-pro@1.0.0 install-panel` (or `node build/index.js install-panel` from source) to copy
  `AE-MCP-Pro-Bridge.jsx` into AE's *ScriptUI Panels* folder. On Windows, run the installer in an Administrator terminal.
  Restart AE and open **Window › AE-MCP-Pro-Bridge.jsx**, or
- without installing: **File › Scripts › Run Script File…** and pick `build/AE-MCP-Pro-Bridge.jsx` (`doctor` and
  `install-panel` print its full path).

Keep the panel open (dock it anywhere). The server uses it automatically when its heartbeat is fresh and falls back to
direct mode otherwise.

### Check the connection

```bash
node build/index.js doctor
```

prints the AE installs found, whether AE and the panel are running, and a live ping. Inside a chat, the `bridge_status`
tool does the same.

## Examples (what you can ask)

- “Create a 1080p 10-second comp called *Promo*, add a dark blue background and a centered title ‘Summer Sale’ in
  Montserrat Bold, then make it slide up word by word.”
- “Draw this SVG logo as a shape layer and animate it drawing on over 2 seconds.”
- “Add a camera rig and orbit the camera 90° around the scene over 6 seconds, with depth of field.”
- “Import `music.wav`, detect the beats and put a marker on each one.”
- “Find every expression error in this project and fix them.”
- “Show me frame 3 s of the comp.” → the frame comes back as an image.

## How it works

```
MCP client ──stdio──▶ ae-mcp-pro (Node) ──JSON files──▶ After Effects (ExtendScript)
                                         │  panel : ScriptUI panel polls a queue folder (app.scheduleTask)
                                         └─ direct: AfterFX.exe -r stub.jsx (macOS: osascript DoScriptFile)
```

- `src/tools/*.ts` declare tools (name, description, zod schema). The server forwards arguments to the ExtendScript handler
  with the same name in `jsx/modules/*.jsx`, registered with `AEMCP.register(name, fn)`.
- `jsx/core/00-core.jsx` is a small ES3 runtime: JSON codec, resolvers for comps/layers/properties, value conversion, undo
  grouping and dialog suppression.
- The bridge folder is `%APPDATA%\ae-mcp-pro\bridge` (macOS: `~/Library/Application Support/ae-mcp-pro/bridge`).

### Environment variables

| Variable | Meaning |
|---|---|
| `AE_MCP_TRANSPORT` | `auto` (default), `panel` or `direct` |
| `AE_PATH` | Path to `AfterFX.exe` (or its *Support Files* folder) if AE is installed somewhere unusual |
| `AE_MCP_HOME` | Override the data folder (bridge + temp files) |

## Development

```bash
npm run build                 # tsc + bundle jsx -> build/
npm run ci:quick              # typecheck, ES3 lint of jsx, unit tests (also the git pre-commit hook)
npm run ci                    # full: build, TS<->JSX contract, unit tests, docs in sync, repo hygiene
npm run ci -- --live          # + end-to-end tests against a running After Effects
node tools/dev-call.mjs layers create_null '{"comp":"Main","name":"Ctrl"}'   # live-test one handler
```

ExtendScript is ES3: no `let`/`const`, arrow functions, `Array#map`, `JSON`… `tools/check-jsx.mjs` parses every `.jsx` file
as ES3 and rejects modern APIs; use the `AEMCP.u.*` and `AEMCP.json.*` helpers instead.

Adding a tool: add a `ToolDef` to `src/tools/<group>.ts`, register a handler with the same name in `jsx/modules/<group>.jsx`,
add a case to `tests/live/cases/<group>.mjs`, run `node tools/gen-docs.mjs`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| “After Effects is not running” | Start AE (or call `launch_after_effects`). |
| Calls time out in direct mode | Close any open dialog in AE; enable *Allow Scripts to Write Files and Access Network*. |
| “panel did not pick up the command” | The panel is paused or AE is busy (rendering) — press *Resume* in the panel. |
| A tool can't find a property | Use `list_properties` on the layer to see exact names/matchNames. |

## License

MIT — see [LICENSE](LICENSE). After Effects is a trademark of Adobe Inc.; this project is not affiliated with or endorsed
by Adobe.
