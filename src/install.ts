import fs from "node:fs";
import path from "node:path";
import { findAEInstalls, PANEL_JSX } from "./config.js";

export interface InstallReport {
  source: string;
  installed: string[];
  failed: { target: string; error: string }[];
  next: string;
}

/** Copy the bridge panel into each installed AE's ScriptUI Panels folder. */
export function installPanel(version?: string): InstallReport {
  const report: InstallReport = { source: PANEL_JSX, installed: [], failed: [], next: "" };
  if (!fs.existsSync(PANEL_JSX)) {
    report.next = "Panel script not built yet. Run 'npm run build' first.";
    return report;
  }
  const installs = findAEInstalls().filter((i) => !version || i.version === version);
  for (const ins of installs) {
    const scripts = process.platform === "win32" ? path.join(ins.dir, "Scripts") : path.join(ins.dir, "Scripts");
    const target = path.join(scripts, "ScriptUI Panels", path.basename(PANEL_JSX));
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(PANEL_JSX, target);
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
    : `${report.failed.length ? elevated + ", or " : ""}open it without installing: in After Effects use File > Scripts > Run Script File... and pick ${PANEL_JSX}. ` +
      "(Direct mode also works with no panel at all, just slower.)";
  return report;
}
