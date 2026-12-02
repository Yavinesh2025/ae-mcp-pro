/**
 * Bridge between the MCP server (Node) and After Effects (ExtendScript).
 *
 * Two transports:
 *  - panel : the AE-MCP-Pro-Bridge ScriptUI panel polls <bridge>/queue/*.json and writes <bridge>/results/<id>.json.
 *            Fast (~100 ms round trip), library loaded once. Preferred when its heartbeat is fresh.
 *  - direct: no panel needed. Writes a tiny .jsx and runs `AfterFX.exe -r file.jsx`, which executes it inside the
 *            already running AE instance (macOS: osascript DoScriptFile). Slower (~0.5-1.5 s per call).
 * Both use the same request/response JSON envelope handled by AEMCP.dispatch in jsx/core/00-core.jsx.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { bridgeDir, findAEInstalls, LIB_JSX, runningAE } from "./config.js";

export type Transport = "panel" | "direct";
export type TransportMode = "auto" | Transport;

export interface BridgeResponse {
  id?: string;
  ok: boolean;
  result?: unknown;
  error?: { message: string; command?: string | null };
  ms?: number;
  aeVersion?: string;
  transport?: Transport;
}

export interface PanelStatus {
  alive: boolean;
  ageMs: number | null;
  info: Record<string, unknown> | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const toSlash = (p: string) => p.split(path.sep).join("/").split("\\").join("/");
const jsxString = (p: string) => JSON.stringify(toSlash(p));

export class Bridge {
  readonly dir: string;
  mode: TransportMode;
  defaultTimeoutMs = 60_000;
  private tail: Promise<unknown> = Promise.resolve();
  private seq = 0;
  private aeCache: { at: number; pid: number; exe: string | null } | null = null;

  /** ExtendScript library used by direct mode (dev tools point this at a partial bundle). */
  libPath: string;

  constructor(opts: { mode?: TransportMode; dir?: string; libPath?: string } = {}) {
    this.dir = opts.dir ?? bridgeDir();
    this.libPath = opts.libPath ?? LIB_JSX;
    const envMode = (process.env.AE_MCP_TRANSPORT || "auto").toLowerCase() as TransportMode;
    this.mode = opts.mode ?? (["auto", "panel", "direct"].includes(envMode) ? envMode : "auto");
    this.cleanStaleStubs();
  }

  /** Identity of the library file (path + mtime, forward slashes) - same string for panel and direct mode. */
  libStamp(): string | null {
    try {
      return `${toSlash(this.libPath)}|${fs.statSync(this.libPath).mtimeMs}`;
    } catch {
      return null;
    }
  }

  /** Is the bridge panel running inside AE? */
  panelStatus(): PanelStatus {
    const hb = path.join(this.dir, "heartbeat.json");
    try {
      const info = JSON.parse(fs.readFileSync(hb, "utf8")) as Record<string, unknown>;
      const age = Date.now() - Number(info.time ?? 0);
      return { alive: age < 4000 && info.running !== false, ageMs: age, info };
    } catch {
      return { alive: false, ageMs: null, info: null };
    }
  }

  /** Running AE process (cached for 5 s). */
  aeProcess(): { pid: number; exe: string | null } | null {
    if (this.aeCache && Date.now() - this.aeCache.at < 5000) return this.aeCache;
    const r = runningAE();
    if (!r) {
      this.aeCache = null;
      return null;
    }
    // keep a previously resolved exe path for the same pid (Get-Process is slow)
    const exe = r.exe ?? (this.aeCache?.pid === r.pid ? this.aeCache.exe : null);
    this.aeCache = { at: Date.now(), pid: r.pid, exe };
    return this.aeCache;
  }

  /** Pick the transport for the next call. */
  chooseTransport(): Transport | { error: string } {
    if (this.mode === "panel") return "panel";
    if (this.mode === "direct") return "direct";
    const ps = this.panelStatus();
    if (ps.alive) return "panel";
    const ae = this.aeProcess();
    // panel heartbeat stalls while AE is busy (e.g. rendering) -> keep using the panel for a while
    if (ae && ps.ageMs !== null && ps.ageMs < 120_000 && ps.info?.running !== false) return "panel";
    if (ae) return "direct";
    return {
      error:
        "After Effects is not running. Start After Effects (or call the 'launch_after_effects' tool), then retry. " +
        "For the fastest connection open Window > AE-MCP-Pro-Bridge.jsx inside AE.",
    };
  }

  /** Call an ExtendScript command. Calls are serialized: AE runs one script at a time anyway. */
  call(command: string, args: Record<string, unknown> = {}, opts: { timeoutMs?: number } = {}): Promise<BridgeResponse> {
    const run = async (): Promise<BridgeResponse> => {
      const t = this.chooseTransport();
      if (typeof t !== "string") return { ok: false, error: { message: t.error, command } };
      const id = `${Date.now()}-${process.pid}-${String(++this.seq).padStart(5, "0")}`;
      // libPath/libStamp let an already-open panel hot-reload the library when the server was updated
      const libStamp = this.libStamp();
      const libPath = libStamp ? toSlash(this.libPath) : null;
      const req = JSON.stringify({ id, command, args, libPath, libStamp });
      const timeout = opts.timeoutMs ?? this.defaultTimeoutMs;
      try {
        const res = t === "panel" ? await this.viaPanel(id, req, timeout) : await this.viaDirect(id, req, timeout);
        res.transport = t;
        return res;
      } catch (e) {
        return { ok: false, transport: t, error: { message: (e as Error).message, command } };
      }
    };
    const p = this.tail.then(run, run);
    this.tail = p.catch(() => undefined);
    return p;
  }

  private async waitForResult(resPath: string, timeoutMs: number, onTimeout: () => string): Promise<BridgeResponse> {
    const deadline = Date.now() + timeoutMs;
    let delay = 10;
    const start = Date.now();
    while (Date.now() < deadline) {
      if (fs.existsSync(resPath)) {
        try {
          const text = fs.readFileSync(resPath, "utf8");
          const res = JSON.parse(text) as BridgeResponse;
          fs.rmSync(resPath, { force: true });
          return res;
        } catch {
          // partially visible file - retry shortly
        }
      }
      await sleep(delay);
      delay = Date.now() - start < 500 ? 10 : Math.min(delay + 10, 100);
    }
    throw new Error(onTimeout());
  }

  private async viaPanel(id: string, req: string, timeoutMs: number): Promise<BridgeResponse> {
    const q = path.join(this.dir, "queue", `${id}.json`);
    const res = path.join(this.dir, "results", `${id}.json`);
    fs.writeFileSync(q + ".tmp", req, "utf8");
    fs.renameSync(q + ".tmp", q);
    return this.waitForResult(res, timeoutMs, () => {
      if (fs.existsSync(q)) {
        fs.rmSync(q, { force: true });
        return "The AE-MCP-Pro-Bridge panel did not pick up the command. Is the panel open and not paused? " +
          "(AE also pauses scripts while a modal dialog is open.)";
      }
      return `After Effects did not finish within ${Math.round(timeoutMs / 1000)} s. It may still be working; check AE.`;
    });
  }

  private async viaDirect(id: string, req: string, timeoutMs: number): Promise<BridgeResponse> {
    const lib = this.libPath;
    if (!fs.existsSync(lib)) throw new Error(`ExtendScript library missing at ${lib}. Run 'npm run build'.`);
    const ddir = path.join(this.dir, "direct");
    const reqPath = path.join(ddir, `${id}.req.json`);
    const resPath = path.join(ddir, `${id}.res.json`);
    const jsxPath = path.join(ddir, `${id}.jsx`);
    const stamp = this.libStamp() ?? "";
    fs.writeFileSync(reqPath, req, "utf8");
    fs.writeFileSync(
      jsxPath,
      [
        "(function () {",
        `  if (typeof $.global.AEMCP === "undefined" || $.global.AEMCP.libStamp !== ${JSON.stringify(stamp)}) {`,
        `    $.evalFile(new File(${jsxString(lib)}));`,
        `    $.global.AEMCP.libStamp = ${JSON.stringify(stamp)};`,
        "  }",
        `  $.global.AEMCP.runFiles(${jsxString(reqPath)}, ${jsxString(resPath)});`,
        "}());",
      ].join("\n"),
      "utf8"
    );
    const launched = this.launchScript(jsxPath);
    try {
      const res = await this.waitForResult(resPath, timeoutMs, () =>
        `No reply from After Effects within ${Math.round(timeoutMs / 1000)} s (direct mode). Make sure AE is not showing a ` +
        "modal dialog and that Preferences > Scripting & Expressions > 'Allow Scripts to Write Files and Access Network' is on. " +
        "The command was cancelled and will not run later."
      );
      for (const f of [jsxPath, launched]) fs.rmSync(f, { force: true });
      return res;
    } finally {
      // Always remove the request. On timeout the stub .jsx is KEPT on purpose: AE may still execute the queued `-r`
      // later; with the request gone the stub is a no-op (AEMCP.runFiles returns early), whereas a deleted stub could
      // make AE show a "cannot open file" dialog, and a kept request would run after the caller gave up (double work).
      fs.rmSync(reqPath, { force: true });
    }
  }

  /** Delete leftover direct-mode stubs (from timeouts) older than an hour. */
  private cleanStaleStubs(): void {
    const cutoff = Date.now() - 3_600_000;
    for (const d of [path.join(this.dir, "direct"), this.runDir?.copy ? this.runDir.dir : ""]) {
      if (!d || !fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f);
        try {
          if (fs.statSync(p).mtimeMs < cutoff) fs.rmSync(p, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }

  private runDir: { dir: string; copy: boolean } | null = null;

  /**
   * `AfterFX.exe -r` silently ignores script paths containing spaces (verified on AE 26.5), which would break direct
   * mode for every Windows user whose profile path has a space. Use the folder's 8.3 short alias, or, when 8.3 names
   * are disabled on that volume, copy the stub into a space-free folder under %ProgramData%.
   */
  private spaceFreePath(file: string): string {
    if (!/\s/.test(file)) return file;
    if (!this.runDir) {
      let alias = "";
      try {
        alias = execFileSync("cmd.exe", ["/d", "/c", `for %I in ("${path.dirname(file)}") do @echo %~sI`], {
          encoding: "utf8",
          windowsHide: true,
          timeout: 5000,
        }).trim();
      } catch {
        alias = "";
      }
      if (alias && !/\s/.test(alias) && fs.existsSync(alias)) {
        this.runDir = { dir: alias, copy: false };
      } else {
        const dir = path.join(process.env.ProgramData || "C:\\ProgramData", "ae-mcp-pro-run");
        if (/\s/.test(dir)) throw new Error(`No space-free folder for AfterFX -r (tried ${dir}). Use the bridge panel.`);
        fs.mkdirSync(dir, { recursive: true });
        this.runDir = { dir, copy: true };
      }
    }
    const target = path.join(this.runDir.dir, path.basename(file));
    if (this.runDir.copy) fs.copyFileSync(file, target);
    return target;
  }

  /** Ask the running AE to execute a script file. */
  private launchScript(jsxPath: string): string {
    if (process.platform === "win32") {
      const exe = this.aeProcess()?.exe ?? findAEInstalls()[0]?.exe;
      if (!exe) throw new Error("Could not find AfterFX.exe. Set the AE_PATH environment variable.");
      const runPath = this.spaceFreePath(jsxPath);
      const child = spawn(exe, ["-r", runPath], { detached: true, stdio: "ignore", windowsHide: true });
      child.on("error", () => undefined);
      child.unref();
      return runPath;
    }
    const app = findAEInstalls()[0]?.exe;
    if (!app) throw new Error("Could not find the After Effects application. Set AE_PATH.");
    const script = `tell application ${JSON.stringify(app)} to DoScriptFile ${JSON.stringify(jsxPath)}`;
    const child = spawn("osascript", ["-e", script], { detached: true, stdio: "ignore" });
    child.on("error", () => undefined);
    child.unref();
    return jsxPath;
  }
}
