// The YAVINESH logo renders as a clean 5-row block, and the README shows the same logo.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { banner, LOGO_TEXT, renderLogo } from "../../src/banner";

describe("logo", () => {
  it("renders 5 rows with only block and space characters", () => {
    for (const opts of [{}, { wide: true }]) {
      const rows = renderLogo(opts);
      expect(rows).toHaveLength(5);
      for (const r of rows) expect(r).toMatch(/^[█ ]+$/);
    }
  });

  it("is 45 cells wide (fits 80 columns) and 90 when wide", () => {
    expect(Math.max(...renderLogo().map((r) => r.length))).toBe(45);
    expect(Math.max(...renderLogo({ wide: true }).map((r) => r.length))).toBe(90);
  });

  it("has an ASCII fallback and adds color codes only when asked", () => {
    expect(renderLogo({ ascii: true }).join("")).toMatch(/^[# ]+$/);
    expect(renderLogo({ color: true }).join("")).toContain("\x1b[38;5;");
    expect(renderLogo().join("")).not.toContain("\x1b");
  });

  it("banner names the author and has no color on a non-TTY stream", () => {
    const text = banner({ isTTY: false } as NodeJS.WriteStream);
    expect(text).toContain("by Yavinesh");
    expect(text).not.toContain("\x1b");
    expect(LOGO_TEXT).toBe("YAVINESH");
  });

  it("README starts with the same logo", () => {
    const readme = fs.readFileSync("README.md", "utf8");
    expect(readme).toContain(renderLogo().join("\n"));
  });
});
