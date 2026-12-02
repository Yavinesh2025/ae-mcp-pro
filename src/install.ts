import fs from "node:fs";
import path from "node:path";
import { findAEInstalls, PANEL_JSX, type AEInstall } from "./config.js";

export interface InstallReport {
  source: string;
  /** AE versions found on this machine (before any version filter). */
  found: string[];
  installed: string[];
  failed: { target: string; error: string }[];
  /** Why nothing was attempted (panel not built, no AE, version not installed). Absent when copies were attempted. */
  problem?: string;
  next: string;
}

/** Overridable inputs, so tests never touch the real AE folders. */
export interface InstallDeps {
  installs?: AEInstall[];
  panelPath?: string;
}

/** Copy the bridge panel into each installed AE's ScriptUI Panels folder. */
export function installPanel(version?: string, deps: InstallDeps = {}): InstallReport {
  const panel = deps.panelPath ?? PANEL_JSX;
  const report: InstallReport = { source: panel, found: [], installed: [], failed: [], next: "" };
  const runScriptHint =
    `open it without installing: in After Effects use File > Scripts > Run Script File... and pick ${panel}. ` +
    "(Direct mode also works with no panel at all, just slower.)";
  if (!fs.existsSync(panel)) {
    report.problem = "Panel script not built yet.";
    report.next = "Run 'npm run build' first.";
    return report;
  }
  const all = deps.installs ?? findAEInstalls();
  report.found = all.map((i) => i.version);
  const installs = all.filter((i) => !version || i.version === version);
  if (!installs.length) {
    report.problem = !all.length
      ? "No After Effects installation found."
      : `After Effects ${version} is not installed (found: ${report.found.join(", ")}).`;
    report.next = (all.length ? "Call again without 'version' or with one of the found versions, or " : "") + runScriptHint;
    return report;
  }
  for (const ins of installs) {
    const target = path.join(ins.dir, "Scripts", "ScriptUI Panels", path.basename(panel));
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(panel, target);
      report.installed.push(target);
    } catch (e) {
      report.failed.push({ target, error: (e as Error).message });
    }
  }
  const elevated =
    process.platform === "win32"
      ? "Run the same command from an Administrator terminal (Program Files is write-protected)"
      : "Run the same command with sudo";
  report.next = report.installed.length
    ? "Restart After Effects, then open Window > AE-MCP-Pro-Bridge.jsx and dock the panel. Keep it open while using the MCP."
    : `${elevated}, or ${runScriptHint}`;
  return report;
}
