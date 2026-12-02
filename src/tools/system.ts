import fs from "node:fs";
import { spawn } from "node:child_process";
import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { errorResult, jsonResult } from "../registry.js";
import { findAEInstalls, LIB_JSX, PANEL_JSX } from "../config.js";
import { installPanel } from "../install.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const tools: ToolDef[] = [
  {
    name: "bridge_status",
    title: "Bridge status",
    description:
      "Check the connection to After Effects: whether AE is running, whether the bridge panel is open, which transport " +
      "is used (panel = fast, direct = AfterFX -r, no panel needed), installed AE versions, and a live ping. Call this first if anything fails.",
    input: {},
    readOnly: true,
    local: async (_args, { bridge }) => {
      const panel = bridge.panelStatus();
      const ae = bridge.aeProcess();
      const transport = bridge.chooseTransport();
      let ping: unknown = null;
      if (typeof transport === "string") {
        const r = await bridge.call("ping", {}, { timeoutMs: 20_000 });
        ping = r.ok ? r.result : { error: r.error?.message };
      }
      return jsonResult({
        afterEffectsRunning: !!ae,
        aePid: ae?.pid ?? null,
        aeExe: ae?.exe ?? null,
        panel,
        transportMode: bridge.mode,
        transport: typeof transport === "string" ? transport : null,
        problem: typeof transport === "string" ? null : transport.error,
        bridgeDir: bridge.dir,
        libraryBuilt: fs.existsSync(LIB_JSX),
        panelScript: PANEL_JSX,
        installs: findAEInstalls().map((i) => ({ version: i.version, exe: i.exe })),
        ping,
      });
    },
  },
  {
    name: "launch_after_effects",
    title: "Launch After Effects",
    description:
      "Start After Effects if it is not running (newest installed version unless 'version' is given, e.g. '2026'), " +
      "optionally opening a project file, and wait until it answers scripts.",
    input: {
      version: z.string().optional().describe("Installed version year, e.g. '2025' or '2026'. Default: newest."),
      projectPath: z.string().optional().describe("Optional .aep file to open."),
      waitSeconds: z.number().optional().describe("How long to wait for AE to become scriptable (default 180)."),
    },
    local: async (args, { bridge }) => {
      if (bridge.aeProcess()) return jsonResult({ alreadyRunning: true, pid: bridge.aeProcess()?.pid });
      const installs = findAEInstalls();
      const pick = args.version ? installs.find((i) => i.version === String(args.version)) : installs[0];
      if (!pick) return errorResult(`After Effects ${args.version ?? ""} not found. Installed: ${installs.map((i) => i.version).join(", ") || "none"}.`);
      const argv = args.projectPath ? [String(args.projectPath)] : [];
      const child =
        process.platform === "win32"
          ? spawn(pick.exe, argv, { detached: true, stdio: "ignore" })
          : spawn("open", ["-a", pick.exe, ...argv], { detached: true, stdio: "ignore" });
      child.on("error", () => undefined);
      child.unref();
      const deadline = Date.now() + Number(args.waitSeconds ?? 180) * 1000;
      while (Date.now() < deadline) {
        await sleep(3000);
        if (!bridge.aeProcess()) continue;
        const r = await bridge.call("ping", {}, { timeoutMs: 15_000 });
        if (r.ok) return jsonResult({ launched: true, version: pick.version, ping: r.result });
      }
      return jsonResult({
        launched: true,
        version: pick.version,
        ready: false,
        note: "AE started but did not answer a script yet (it may still be loading, or showing a startup dialog). Retry bridge_status shortly.",
      });
    },
  },
  {
    name: "install_bridge_panel",
    title: "Install the bridge panel",
    description:
      "Copy the AE-MCP-Pro-Bridge.jsx panel into After Effects' ScriptUI Panels folder(s) so it appears under the Window menu. " +
      "The panel makes every call ~10x faster than direct mode. Writing into Program Files may need an elevated terminal; " +
      "the result explains the fallback (File > Scripts > Run Script File).",
    input: { version: z.string().optional().describe("Only this AE version (e.g. '2026'). Default: all installed.") },
    local: async (args) => {
      const report = installPanel(args.version ? String(args.version) : undefined);
      // Nothing installed = the call failed; flag it so clients don't read the report as success.
      return report.installed.length ? jsonResult(report) : { ...jsonResult(report), isError: true };
    },
  },
  {
    name: "get_app_info",
    title: "App & project info",
    description: "After Effects version, build, OS, memory use, number of installed effects/fonts, and open project summary.",
    input: {},
    readOnly: true,
  },
  {
    name: "run_script",
    title: "Run ExtendScript",
    description:
      "Execute arbitrary ExtendScript (ES3 JavaScript) inside After Effects and return the value of the last expression. " +
      "Use it for anything no dedicated tool covers. The full AE scripting DOM is available (app, app.project, CompItem, ...), " +
      "plus the AEMCP helper library (AEMCP.getComp(ref), AEMCP.getLayer(comp, ref), AEMCP.getProp(layer, path), " +
      "AEMCP.describeLayer(L), AEMCP.call('<tool name>', args)). AE objects in the result are summarized to JSON. " +
      "With wrapInFunction=true the code is a function body: use `return`, and read inputs from `args`. Runs inside one undo group.",
    input: {
      code: z.string().describe("ExtendScript source. No let/const/arrow functions (ES3)."),
      wrapInFunction: z.boolean().optional().describe("Treat code as a function body (use return)."),
      args: z.record(z.string(), z.any()).optional().describe("Values passed to the function as `args` (wrapInFunction only)."),
      timeoutSeconds: z.number().optional().describe("Max seconds to wait (default 60)."),
    },
    destructive: true,
    local: async (args, { bridge }) => {
      const r = await bridge.call("run_script", args, { timeoutMs: Number(args.timeoutSeconds ?? 60) * 1000 });
      return r.ok ? jsonResult(r.result) : errorResult(`Script error: ${r.error?.message}`);
    },
  },
  {
    name: "run_script_file",
    title: "Run a .jsx file",
    description: "Execute an ExtendScript .jsx/.jsxbin file inside After Effects and return its final value.",
    input: { path: z.string().describe("Absolute path to the script file.") },
    destructive: true,
    timeoutMs: 300_000,
  },
  {
    name: "batch",
    title: "Batch commands",
    description:
      "Run many tool commands in ONE round trip and ONE undo step (much faster than separate calls). Each entry is " +
      "{command: '<tool name>', args: {...}} using the same argument names as the individual tools. Only tools that run " +
      "inside AE can be batched (not bridge_status/launch_after_effects/install_bridge_panel/preview tools that return images). " +
      "Stops at the first error unless stopOnError=false.",
    input: {
      commands: z
        .array(z.object({ command: z.string(), args: z.record(z.string(), z.any()).optional() }))
        .min(1)
        .describe("Commands to run in order."),
      stopOnError: z.boolean().optional().describe("Stop at the first failing command (default true)."),
    },
    destructive: true,
    timeoutMs: 300_000,
  },
];
