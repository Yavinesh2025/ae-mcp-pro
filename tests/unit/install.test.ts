// install_bridge_panel: success, failure and "version not installed" are reported clearly (temp dirs only).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { installPanel } from "../../src/install";
import { createServer } from "../../src/server";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aemcp-install-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const panelPath = path.join(tmp, "AE-MCP-Pro-Bridge.jsx");
fs.writeFileSync(panelPath, "// panel");

function fakeInstall(version: string, dir: string) {
  return { version, dir, exe: path.join(dir, "AfterFX.exe"), aerender: path.join(dir, "aerender.exe") };
}

describe("installPanel", () => {
  it("copies the panel into ScriptUI Panels", () => {
    const dir = path.join(tmp, "ok");
    const r = installPanel(undefined, { panelPath, installs: [fakeInstall("2026", dir)] });
    expect(r.installed).toEqual([path.join(dir, "Scripts", "ScriptUI Panels", "AE-MCP-Pro-Bridge.jsx")]);
    expect(fs.existsSync(r.installed[0])).toBe(true);
    expect(r.problem).toBeUndefined();
  });

  it("reports a copy failure with the fallback", () => {
    const dir = path.join(tmp, "blocked");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "Scripts"), "a file where the folder should be");
    const r = installPanel(undefined, { panelPath, installs: [fakeInstall("2026", dir)] });
    expect(r.installed).toEqual([]);
    expect(r.failed).toHaveLength(1);
    expect(r.next).toContain("Run Script File");
  });

  it("names the missing version and lists the found ones", () => {
    const r = installPanel("1999", { panelPath, installs: [fakeInstall("2026", path.join(tmp, "x"))] });
    expect(r.installed).toEqual([]);
    expect(r.failed).toEqual([]);
    expect(r.found).toEqual(["2026"]);
    expect(r.problem).toBe("After Effects 1999 is not installed (found: 2026).");
  });

  it("says when no After Effects is installed", () => {
    const r = installPanel(undefined, { panelPath, installs: [] });
    expect(r.problem).toBe("No After Effects installation found.");
  });
});

describe("install_bridge_panel tool", () => {
  it("returns isError when nothing was installed", async () => {
    const server = createServer();
    const client = new Client({ name: "unit", version: "0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    // A version that can never exist: no real AE folder is touched.
    const res = await client.callTool({ name: "install_bridge_panel", arguments: { version: "1999" } });
    expect(res.isError).toBe(true);
    const text = (res.content as { type: string; text: string }[])[0].text;
    expect(JSON.parse(text).problem).toMatch(/After Effects 1999 is not installed|No After Effects installation found/);
    await client.close();
  });
});
