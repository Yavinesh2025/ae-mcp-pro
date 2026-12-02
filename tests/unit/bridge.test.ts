// Bridge protocol tests with a fake "panel" (a Node loop that plays After Effects' role on the file queue).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Bridge } from "../../src/bridge";

const dirs: string[] = [];
function tempBridgeDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "aemcp-test-"));
  for (const s of ["queue", "results", "direct"]) fs.mkdirSync(path.join(d, s));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** Fake panel: answers every queued request with handler(req). Returns a stop function. */
function fakePanel(dir: string, handler: (req: { id: string; command: string; args: unknown }) => unknown) {
  const beat = () =>
    fs.writeFileSync(path.join(dir, "heartbeat.json"), JSON.stringify({ time: Date.now(), running: true }));
  beat();
  const seen: string[] = [];
  const timer = setInterval(() => {
    beat();
    for (const f of fs.readdirSync(path.join(dir, "queue")).filter((n) => n.endsWith(".json")).sort()) {
      const p = path.join(dir, "queue", f);
      const req = JSON.parse(fs.readFileSync(p, "utf8"));
      fs.rmSync(p);
      seen.push(req.command);
      const out = { id: req.id, ok: true, result: handler(req), ms: 1 };
      fs.writeFileSync(path.join(dir, "results", f), JSON.stringify(out));
    }
  }, 5);
  return { stop: () => clearInterval(timer), seen };
}

describe("Bridge (panel transport)", () => {
  it("round-trips a command through the queue", async () => {
    const dir = tempBridgeDir();
    const panel = fakePanel(dir, (r) => ({ echo: r.args, cmd: r.command }));
    const b = new Bridge({ dir });
    const r = await b.call("ping", { a: 1 });
    panel.stop();
    expect(r.ok).toBe(true);
    expect(r.transport).toBe("panel");
    expect(r.result).toEqual({ echo: { a: 1 }, cmd: "ping" });
  });

  it("serializes concurrent calls in submission order", async () => {
    const dir = tempBridgeDir();
    const panel = fakePanel(dir, (r) => r.command);
    const b = new Bridge({ dir });
    const res = await Promise.all(["a", "b", "c", "d"].map((c) => b.call(c)));
    panel.stop();
    expect(res.map((r) => r.result)).toEqual(["a", "b", "c", "d"]);
    expect(panel.seen).toEqual(["a", "b", "c", "d"]);
  });

  it("reports a clear error and removes the request when the panel never picks it up", async () => {
    const dir = tempBridgeDir();
    const b = new Bridge({ dir, mode: "panel" });
    const r = await b.call("ping", {}, { timeoutMs: 300 });
    expect(r.ok).toBe(false);
    expect(r.error?.message).toMatch(/did not pick up/);
    expect(fs.readdirSync(path.join(dir, "queue"))).toEqual([]);
  });

  it("panelStatus reflects heartbeat freshness", () => {
    const dir = tempBridgeDir();
    const b = new Bridge({ dir });
    expect(b.panelStatus().alive).toBe(false);
    fs.writeFileSync(path.join(dir, "heartbeat.json"), JSON.stringify({ time: Date.now(), running: true }));
    expect(b.panelStatus().alive).toBe(true);
    fs.writeFileSync(path.join(dir, "heartbeat.json"), JSON.stringify({ time: Date.now() - 10_000, running: true }));
    expect(b.panelStatus().alive).toBe(false);
  });
});
