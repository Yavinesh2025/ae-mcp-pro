import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** Root of the installed package (one level above build/). */
export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIB_JSX = path.join(PACKAGE_ROOT, "build", "aemcp-lib.jsx");
export const PANEL_JSX = path.join(PACKAGE_ROOT, "build", "AE-MCP-Pro-Bridge.jsx");

/**
 * Must resolve to the same folder as ExtendScript's `Folder.userData + "/ae-mcp-pro"`:
 * Windows %APPDATA% (Roaming), macOS ~/Library/Application Support.
 */
export function userDataDir(): string {
  if (process.env.AE_MCP_HOME) return process.env.AE_MCP_HOME;
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "ae-mcp-pro");
  }
  return path.join(os.homedir(), "Library", "Application Support", "ae-mcp-pro");
}

export function bridgeDir(): string {
  const d = path.join(userDataDir(), "bridge");
  for (const sub of ["", "queue", "results", "direct"]) fs.mkdirSync(path.join(d, sub), { recursive: true });
  return d;
}

export function tempDir(): string {
  const d = path.join(userDataDir(), "tmp");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

export interface AEInstall {
  version: string;
  dir: string; // ".../Support Files" on Windows, the .app on macOS
  exe: string; // AfterFX.exe / the .app bundle
  aerender: string;
}

/** Find installed After Effects versions, newest first. AE_PATH env overrides (path to AfterFX.exe or Support Files). */
export function findAEInstalls(): AEInstall[] {
  const out: AEInstall[] = [];
  const override = process.env.AE_PATH;
  if (override) {
    const dir = override.toLowerCase().endsWith(".exe") ? path.dirname(override) : override;
    out.push({ version: "custom", dir, exe: path.join(dir, "AfterFX.exe"), aerender: path.join(dir, "aerender.exe") });
  }
  if (process.platform === "win32") {
    const roots = [process.env["ProgramFiles"] || "C:\\Program Files", "C:\\Program Files"];
    for (const root of [...new Set(roots)]) {
      const adobe = path.join(root, "Adobe");
      if (!fs.existsSync(adobe)) continue;
      for (const name of fs.readdirSync(adobe)) {
        const m = name.match(/^Adobe After Effects (?:CC )?(\d{4}|\(Beta\))$/i);
        if (!m) continue;
        const dir = path.join(adobe, name, "Support Files");
        const exe = path.join(dir, "AfterFX.exe");
        if (fs.existsSync(exe)) out.push({ version: m[1], dir, exe, aerender: path.join(dir, "aerender.exe") });
      }
    }
  } else if (process.platform === "darwin") {
    if (fs.existsSync("/Applications")) {
      for (const name of fs.readdirSync("/Applications")) {
        const m = name.match(/^Adobe After Effects (?:CC )?(\d{4}|\(Beta\))$/i);
        if (!m) continue;
        const base = path.join("/Applications", name);
        const app = path.join(base, `${name}.app`);
        if (fs.existsSync(app)) out.push({ version: m[1], dir: base, exe: app, aerender: path.join(base, "aerender") });
      }
    }
  }
  return out.sort((a, b) => (a.version === "custom" ? -1 : b.version === "custom" ? 1 : b.version.localeCompare(a.version)));
}

/** Path of the running After Effects executable, or null when AE is not running. */
export function runningAE(): { pid: number; exe: string | null } | null {
  try {
    if (process.platform === "win32") {
      const out = execFileSync("tasklist", ["/FI", "IMAGENAME eq AfterFX.exe", "/FO", "CSV", "/NH"], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 5000,
      });
      const m = out.match(/"AfterFX\.exe","(\d+)"/i);
      if (!m) return null;
      const pid = Number(m[1]);
      let exe: string | null = null;
      try {
        const p = execFileSync(
          "powershell.exe",
          ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pid}).Path`],
          { encoding: "utf8", windowsHide: true, timeout: 8000 }
        ).trim();
        exe = p || null;
      } catch {
        exe = null;
      }
      return { pid, exe };
    }
    const out = execFileSync("pgrep", ["-f", "After Effects.app/Contents/MacOS"], { encoding: "utf8", timeout: 5000 });
    const pid = Number(out.trim().split("\n")[0]);
    return pid ? { pid, exe: null } : null;
  } catch {
    return null;
  }
}
