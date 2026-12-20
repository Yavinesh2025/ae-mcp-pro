# After Effects MCP Server — AE MCP Pro
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-yavinesh2025-ae-mcp-pro-8cffb0c8/badge.svg)](https://www.tensorblock.co/mcp/servers/github-yavinesh2025-ae-mcp-pro-8cffb0c8)


AE MCP Pro is an **Adobe After Effects MCP server** for Claude Code, Claude Desktop, Codex and other clients that
support the Model Context Protocol (MCP) over stdio. Create motion graphics in your local After Effects project
and review rendered frames in chat. You can adjust the timing by prompt or edit the layers and keyframes yourself.

[Install](#install) · [Example prompts](#example-prompts) · [216 tools](docs/TOOLS.md) · [npm](https://www.npmjs.com/package/ae-mcp-pro) · [Official MCP Registry](https://registry.modelcontextprotocol.io/?q=ae-mcp-pro)

[![A lime satellite circles the word ORBIT as its letters bounce in sequence](docs/media/ae-mcp-pro-demo.gif)](https://github.com/Yavinesh2025/ae-mcp-pro/releases/tag/v1.0.0)

[Watch the 12-second demo with sound](https://github.com/user-attachments/assets/7aac0406-bc31-4ffe-9bc3-e78d6009cb7f) · [Recreate ORBIT in After Effects](#recreate-orbit)

## Install

### Requirements

- Adobe After Effects 2024 or newer and Node.js 18 or newer on the same computer.
- The macOS transport awaits live testing. See [test coverage](#development) for the verified Windows setup.
- In After Effects, open **Preferences › Scripting & Expressions** and enable **Allow Scripts to Write Files and Access Network**.

> [!IMPORTANT]
> The server edits the open project. Save your work first and review tool requests before approving them.
> `run_script` and `run_script_file` can execute arbitrary ExtendScript. Only run scripts you trust.

### Connect your MCP client

Choose your client below. The commands use [ae-mcp-pro 1.0.0 on npm](https://www.npmjs.com/package/ae-mcp-pro).
You can start in direct mode without installing a panel.

**Claude Code**

```bash
claude mcp add ae-mcp-pro -- npx -y ae-mcp-pro@1.0.0
```

**Codex CLI**

```bash
codex mcp add ae-mcp-pro -- npx -y ae-mcp-pro@1.0.0
```

**Claude Desktop**

Add `ae-mcp-pro` to the `mcpServers` object in `claude_desktop_config.json`. Keep any existing server entries.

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

### Check the connection

Open After Effects and run the following command in a terminal.

```bash
npx -y ae-mcp-pro@1.0.0 doctor
```

Look for `ok via direct` or `ok via panel` on the `ping` line. A panel status of `not detected` is normal in
direct mode. To verify the connection from your client, start a new chat and ask it to run `bridge_status`
and report the After Effects version.

<details>
<summary>Terminal banner for the doctor command</summary>

```text
█   █  ███  █   █ ███ █   █ █████  ████ █   █
 █ █  █   █ █   █  █  ██  █ █     █     █   █
  █   █████ █   █  █  █ █ █ ████   ███  █████
  █   █   █  █ █   █  █  ██ █         █ █   █
  █   █   █   █   ███ █   █ █████ ████  █   █

AE MCP Pro v1.0.0 - After Effects MCP server by Yavinesh
```

</details>

## Example prompts

Try this in a blank project. It uses text and a solid layer, so you can start without importing footage.

> Create a five-second, 1920 × 1080 composition called Night Shift at 30 fps. Add a navy solid and a centered
> white text layer that reads “Night Shift”. Slide the words up one at a time over the first second.
> Show me a contact sheet at 0.25, 0.5, 0.75 and 1 second.

Then refine the same composition.

> Shorten the title animation to half a second. Keep the existing text layer and show me the frame at 0.5 seconds.

| Task | Prompt |
|---|---|
| Animate an SVG | Convert this SVG path into an editable shape layer. Use a white stroke with no fill and draw it on over two seconds with Trim Paths. |
| Match cuts to music | Detect beats on the Music layer and add a numbered composition marker at each beat. |
| Move a 3D camera | In the active 3D scene, orbit the camera 90° around the subject over six seconds. Keep the subject in focus. |
| Check a project | Report missing footage, missing fonts and expression errors. Show the affected layers and property paths before making edits. |
| Prepare a render | Add Night Shift to the render queue. Show me the output settings and wait before starting the render. |

### Recreate ORBIT

The demo uses 30 editable layers. A satellite passes in front of the title and behind it. Each letter
starts its bounce two frames after the previous letter.

To try the same animation, [build the repository from source](#from-source), save your work and open
a blank After Effects project. The example uses **Arial Bold** and **Arial Black**. From the repository
folder, run the following command.

```bash
node examples/orbit.mjs
```

The [example script](examples/orbit.mjs) connects to the local MCP server over stdio. It calls
`create_comp` and groups the shape, text and keyframe edits in a single `batch` call. It leaves the
composition open for you to edit. The video soundtrack was added separately.

Try asking your MCP client to change the animation.

> In ORBIT, change the five title letters to pale blue. Keep their existing keyframes.
> Show me a contact sheet at 0, 1.75, 2 and 3 seconds.

## Tool reference

[![AE MCP Pro on Glama](https://glama.ai/mcp/servers/Yavinesh2025/ae-mcp-pro/badges/score.svg)](https://glama.ai/mcp/servers/Yavinesh2025/ae-mcp-pro)

Browse the [tool schemas on Glama](https://glama.ai/mcp/servers/Yavinesh2025/ae-mcp-pro) before installing.
To run the tools, connect your MCP client on the computer where After Effects is installed.

The [full reference](docs/TOOLS.md) lists the arguments for all **216 tools** in 11 groups.
Run `npx -y ae-mcp-pro@1.0.0 list-tools` to print their names without opening After Effects.

| Group | Tools | Highlights |
|---|---:|---|
| System & scripting | 7 | Connection checks, app launch, ExtendScript and batch commands |
| Project & footage | 27 | File and sequence import, folders, footage interpretation, proxies, relinking and file collection |
| Compositions | 17 | 1080p, 4K and social presets, precomposing, deep duplication, resizing, cropping and nested composition flowcharts |
| Layers | 37 | Solids, nulls, adjustment layers, parenting, switches, track mattes, trimming, time remapping and alignment |
| Properties, keyframes & expressions | 26 | Easing, wiggle, loops, property links and baking expressions into keyframes |
| Effects & presets | 17 | Effect parameters, copying effects, `.ffx` presets, 18 looks and layer styles |
| Text | 18 | Point and paragraph text, fonts, styles, animators, 9 animation presets, text on a path and conversion to shapes |
| Shapes & masks | 18 | Paths, fills, strokes, 9 shape modifiers, SVG import, draw-on animation and mask conversion |
| Render, export & previews | 14 | Frame previews, contact sheets, render queue, background `aerender` jobs and Adobe Media Encoder |
| 3D, markers & audio | 19 | Cameras, depth of field, lights, materials, rigs, orbits, markers, audio fades and beat detection |
| Workflow, selection & audits | 16 | Undo, redo, menu commands, project health, expression errors, batch renaming, organization, Essential Graphics and MOGRT export |

- Use `preview_frame` for a single rendered image or `preview_frames` with `contactSheet: true` for a labeled grid of up to 16 frames.
- Group related layer edits with `batch` to apply them in one round trip and undo them in a single step. Request previews separately.
- Address a layer by name, index or ID. Address a property by display name, match name or a path such as `Effects/Glow/Glow Radius`.
- `new_project` and `open_project` check for unsaved changes. The server flags destructive tools for the client.

## Other setup options

To use the GitHub release, replace `ae-mcp-pro@1.0.0` in the client commands with the
[release tarball URL](https://github.com/Yavinesh2025/ae-mcp-pro/releases/download/v1.0.0/ae-mcp-pro-1.0.0.tgz).

### From source

```bash
git clone https://github.com/Yavinesh2025/ae-mcp-pro.git
cd ae-mcp-pro
npm ci
npm run build
node build/index.js list-tools
node build/index.js doctor
```

Configure your MCP client to run `node` with the absolute path to `build/index.js` as its argument. For example,
replace the quoted path in this Claude Code command with the one on your machine.

```bash
claude mcp add ae-mcp-pro -- node "/path/to/ae-mcp-pro/build/index.js"
```

### Optional bridge panel

The panel can speed up repeated calls. Choose one of these ways to open it.

- **For this session**, use **File › Scripts › Run Script File…** and select `AE-MCP-Pro-Bridge.jsx` at the
  path shown by `doctor` on the `panel file` line.
- **For the Window menu**, run `npx -y ae-mcp-pro@1.0.0 install-panel` (or `node build/index.js install-panel` from source).
  This copies the panel to each detected installation’s *ScriptUI Panels* folder. Writing to Program Files on Windows
  may require an Administrator terminal. Restart After Effects and open **Window › AE-MCP-Pro-Bridge.jsx**.

Keep the panel open while working. In automatic mode, the server checks the panel’s heartbeat and falls back to
direct mode if the panel is unavailable.

## How it works

```text
MCP client ──stdio──▶ ae-mcp-pro (Node.js) ──JSON files──▶ After Effects (ExtendScript)
```

- In **direct mode**, the server starts a small script with `AfterFX.exe -r` on Windows or `osascript`
  and `DoScriptFile` on macOS. The **bridge panel** uses `app.scheduleTask` to poll a queue instead.
- The modules in `src/tools/` define the tools and their Zod schemas. Most tools call an ExtendScript handler in
  `jsx/modules/*.jsx` registered with `AEMCP.register(name, fn)`.
- The ES3 runtime in `jsx/core/00-core.jsx` handles JSON, composition and layer references, property paths,
  value conversion, undo groups and dialog suppression.
- The default bridge folder is `%APPDATA%\ae-mcp-pro\bridge` on Windows and
  `$HOME/Library/Application Support/ae-mcp-pro/bridge` on macOS.

### Environment variables

| Variable | Meaning |
|---|---|
| `AE_MCP_TRANSPORT` | `auto` (default), `panel` or `direct` |
| `AE_PATH` | Path to `AfterFX.exe` or its *Support Files* folder for a custom Windows installation |
| `AE_MCP_HOME` | Override the Node.js data folder. The panel still uses the default bridge folder. |

## Development

The December 2026 live test run on **After Effects 26.5 and Windows 11** passed **459 of 459 cases**,
covering 213 of 216 tools. The suite excluded `launch_after_effects`, `install_bridge_panel` and `run_script_file`.
The macOS `osascript` transport still needs live testing.

> [!WARNING]
> The live suite closes the current After Effects project and starts a new one. Save your work and open
> a blank project before running `npm run ci -- --live`.

```bash
npm run build                 # tsc + bundle jsx -> build/
npm run ci:quick              # typecheck, ES3 lint of jsx, unit tests (also the git pre-commit hook)
npm run ci                    # build, TS<->JSX contract, unit tests, docs in sync, repo hygiene
npm run ci -- --live          # + end-to-end tests against a running After Effects
node tools/dev-call.mjs layers create_null '{"comp":"Main","name":"Ctrl"}'   # live-test one handler
```

After Effects uses ExtendScript ES3. `tools/check-jsx.mjs` checks each `.jsx` file for unsupported syntax and
APIs, including `let`, `const`, arrow functions, `Array#map` and native `JSON`. Use the `AEMCP.u.*` and
`AEMCP.json.*` helpers.

To add a tool, define a `ToolDef` in `src/tools/<group>.ts`, register a matching handler in `jsx/modules/<group>.jsx`,
add a case to `tests/live/cases/<group>.mjs` and regenerate the reference with `node tools/gen-docs.mjs`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| “After Effects is not running” | Start After Effects or call `launch_after_effects`. |
| Calls time out in direct mode | Close any open dialogs and check that *Allow Scripts to Write Files and Access Network* is enabled. |
| “Panel did not pick up the command” | Wait for any render to finish. If the panel is paused, press *Resume*. |
| A tool can't find a property | Use `list_properties` on the layer to get exact display names and match names. |

If a problem persists, [open an issue](https://github.com/Yavinesh2025/ae-mcp-pro/issues/new) with your
operating system, After Effects version, MCP client, transport and the steps to reproduce it.
Remove private project names and file paths from logs before sharing.

## License

AE MCP Pro is available under the [MIT License](LICENSE). After Effects is a trademark of Adobe Inc.
This project is not affiliated with or endorsed by Adobe.
