// Runs the AE-independent parts of the ExtendScript core (JSON codec, colors, time parsing, utils) in a Node VM
// with minimal stubs for the ExtendScript globals, so regressions show up without After Effects.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..", "..");
function loadCore() {
  class File {}
  class Folder {}
  const ctx: Record<string, unknown> = { File, Folder };
  ctx.$ = { global: ctx };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "jsx/core/00-core.jsx"), "utf8"), ctx);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ctx.AEMCP as any;
}

describe("ExtendScript core (pure helpers)", () => {
  const A = loadCore();

  it("JSON round-trips nested values and escapes control/unicode separators", () => {
    const v = { a: [1, 2.5, -3e-7, null, true], s: 'q"uote\\ \n\t \u2028 \u00e9', o: { deep: { x: "y" } } };
    const text = A.json.stringify(v);
    expect(JSON.parse(text)).toEqual(v);
    expect(A.json.parse(text)).toEqual(v);
    expect(text).not.toMatch(/\u2028/);
  });

  it("JSON maps NaN/Infinity/undefined/functions like JSON.stringify", () => {
    expect(A.json.stringify({ n: NaN, i: Infinity, u: undefined, f: () => 1 })).toBe('{"n":null,"i":null}');
  });

  it("JSON.parse rejects code", () => {
    expect(() => A.json.parse("(function(){return 1})()")).toThrow();
  });

  it("parses colors from hex and 0-255 / 0-1 arrays", () => {
    expect(A.color("#ff8000")).toEqual([1, 128 / 255, 0]);
    expect(A.color("#f00", true)).toEqual([1, 0, 0, 1]);
    expect(A.color([255, 0, 0])).toEqual([1, 0, 0]);
    expect(A.color([0.5, 0.5, 0.5, 1])).toEqual([0.5, 0.5, 0.5]);
    expect(() => A.color("#12")).toThrow(/Bad color/);
    expect(A.hex([1, 0.5, 0])).toBe("#ff8000");
  });

  it("parses times as seconds, frames, timecode", () => {
    const comp = { frameRate: 25, time: 3 };
    expect(A.time(comp, 2)).toBe(2);
    expect(A.time(comp, "50f")).toBe(2);
    expect(A.time(comp, "1.5s")).toBe(1.5);
    expect(A.time(comp, "00:00:01:05")).toBeCloseTo(1.2);
    expect(A.time(comp, "01:02")).toBe(62);
    expect(A.time(comp, undefined)).toBe(3);
  });

  it("ES3 utils behave", () => {
    expect(A.u.map([1, 2], (x: number) => x * 2)).toEqual([2, 4]);
    expect(A.u.filter([1, 2, 3], (x: number) => x > 1)).toEqual([2, 3]);
    expect(A.u.indexOf(["a", "b"], "b")).toBe(1);
    expect(A.u.trim("  x ")).toBe("x");
    expect(A.u.norm("Anchor Point")).toBe("anchorpoint");
    expect(A.u.isArray([])).toBe(true);
  });

  it("enum helpers resolve names flexibly and list valid values", () => {
    const BlendingMode = { NORMAL: 1, COLOR_DODGE: 2, SCREEN: 3 };
    expect(A.enumValue(BlendingMode, "color dodge")).toBe(2);
    expect(A.enumValue(BlendingMode, "colordodge")).toBe(2);
    expect(A.enumName(BlendingMode, 3)).toBe("SCREEN");
    expect(() => A.enumValue(BlendingMode, "nope", "blending mode")).toThrow(/Valid: NORMAL, COLOR_DODGE, SCREEN/);
  });
});
