/**
 * The "YAVINESH" logo shown by the human-facing CLI commands (install-panel, doctor, help).
 * Never print it on stdout while the MCP server runs: stdout is the JSON-RPC channel.
 *
 * The font is kept as ASCII pixel maps ('#' = on) so the source stays ASCII; it is rendered
 * with full blocks on a terminal and with '#' when AEMCP_ASCII=1 (old consoles / logs).
 */
import { VERSION } from "./server.js";

export const LOGO_TEXT = "YAVINESH";

const FONT: Record<string, string[]> = {
  Y: ["#   #", " # # ", "  #  ", "  #  ", "  #  "],
  A: [" ### ", "#   #", "#####", "#   #", "#   #"],
  V: ["#   #", "#   #", "#   #", " # # ", "  #  "],
  I: ["###", " # ", " # ", " # ", "###"],
  N: ["#   #", "##  #", "# # #", "#  ##", "#   #"],
  E: ["#####", "#    ", "#### ", "#    ", "#####"],
  S: [" ####", "#    ", " ### ", "    #", "#### "],
  H: ["#   #", "#   #", "#####", "#   #", "#   #"],
};

/** One gradient color (xterm-256) per letter: cyan -> blue -> violet -> magenta. */
const PALETTE = [51, 45, 39, 33, 63, 99, 135, 171];

export interface LogoOptions {
  /** Draw each pixel two cells wide (squarer look); needs ~90 columns. */
  wide?: boolean;
  color?: boolean;
  ascii?: boolean;
}

/** Render LOGO_TEXT as rows of text (no trailing newline). */
export function renderLogo(opts: LogoOptions = {}): string[] {
  const on = opts.ascii ? "#" : "█";
  const px = opts.wide ? 2 : 1;
  const rows: string[] = [];
  for (let r = 0; r < 5; r++) {
    let line = "";
    LOGO_TEXT.split("").forEach((ch, i) => {
      const glyph = FONT[ch][r].replace(/#/g, on.repeat(px)).replace(/ /g, " ".repeat(px));
      const gap = i < LOGO_TEXT.length - 1 ? " ".repeat(px) : "";
      line += opts.color ? `\x1b[38;5;${PALETTE[i % PALETTE.length]}m${glyph}\x1b[0m${gap}` : glyph + gap;
    });
    rows.push(line.replace(/\s+$/, ""));
  }
  return rows;
}

/** Full banner (logo + tagline) sized and colored for the given stream. */
export function banner(stream: NodeJS.WriteStream = process.stdout): string {
  const tty = !!stream.isTTY;
  const color = tty && !process.env.NO_COLOR && process.env.TERM !== "dumb";
  const ascii = process.env.AEMCP_ASCII === "1";
  const wide = tty && (stream.columns ?? 0) >= 92;
  const dim = (s: string) => (color ? `\x1b[2m${s}\x1b[0m` : s);
  return ["", ...renderLogo({ wide, color, ascii }), "", dim(`AE MCP Pro v${VERSION} - After Effects MCP server by Yavinesh`), ""].join("\n");
}
