import fs from "node:fs";
import { Bridge } from "./bridge.js";
import { findAEInstalls, LIB_JSX, PANEL_JSX } from "./config.js";
import { installPanel } from "./install.js";
import { banner } from "./banner.js";
import { allTools } from "./tools/index.js";

export async function runCli(cmd: string, _rest: string[]): Promise<number> {
  // Logo on the human-facing commands; list-tools stays plain so it can be piped.
  if (cmd !== "list-tools") console.log(banner());
  switch (cmd) {
    case "install-panel": {
      const r = installPanel();
      for (const p of r.installed) console.log(`installed  ${p}`);
      for (const f of r.failed) console.log(`FAILED     ${f.target}\n           ${f.error}`);
      if (r.problem) console.log(`FAILED     ${r.problem}`);
      console.log(`\n${r.next}`);
      return r.installed.length ? 0 : 1;
    }
    case "doctor": {
      const b = new Bridge();
      console.log(`library     ${fs.existsSync(LIB_JSX) ? "ok" : "MISSING"}  ${LIB_JSX}`);
      console.log(`panel file  ${fs.existsSync(PANEL_JSX) ? "ok" : "MISSING"}  ${PANEL_JSX}`);
      console.log(`bridge dir  ${b.dir}`);
      for (const i of findAEInstalls()) console.log(`AE install  ${i.version}  ${i.exe}`);
      const ae = b.aeProcess();
      console.log(`AE running  ${ae ? `yes (pid ${ae.pid}) ${ae.exe ?? ""}` : "no"}`);
      const ps = b.panelStatus();
      console.log(`panel       ${ps.alive ? "alive" : "not detected"}${ps.ageMs !== null ? ` (heartbeat ${Math.round(ps.ageMs / 1000)} s ago)` : ""}`);
      const t = b.chooseTransport();
      if (typeof t !== "string") {
        console.log(`\n${t.error}`);
        return 1;
      }
      const r = await b.call("ping", {}, { timeoutMs: 30_000 });
      console.log(`ping        ${r.ok ? `ok via ${r.transport} (${JSON.stringify(r.result)})` : `FAILED: ${r.error?.message}`}`);
      return r.ok ? 0 : 1;
    }
    case "list-tools": {
      for (const t of allTools) console.log(t.name);
      console.log(`\n${allTools.length} tools`);
      return 0;
    }
    default:
      console.log("Usage: ae-mcp-pro [doctor | install-panel | list-tools]   (no argument = run the MCP server on stdio)");
      return 1;
  }
}
