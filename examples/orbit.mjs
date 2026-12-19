// Run from a built checkout with After Effects open. This adds one editable comp.
// It does not save the project or change the render queue.
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const ink = "#100E20", white = "#FCFAF3", lime = "#D8FF5E", lilac = "#B6AAFF";
const cx = 800, cy = 380, fps = 24;
const radians = degrees => degrees * Math.PI / 180;
const range = (n, make) => Array.from({ length: n }, (_, i) => make(i));

// Ellipses in the same plane as the tilted satellite track.
function orbit(degrees) {
  const a = radians(degrees), tilt = radians(-16);
  const x = 583 * Math.cos(a), y = 145 * Math.sin(a);
  return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
}

export function orbitCommands(comp) {
  const commands = [];
  const add = (command, args) => commands.push({ command, args: { comp, ...args } });
  const shapes = (name, position, ...items) =>
    add("create_shape_layer", { name, position, shapes: items });
  const text = (name, value, position, size, color, font = "Arial-BoldMT", tracking = 0) =>
    add("create_text_layer", { name, text: value, position, centerAnchor: true,
      style: { font, fontSize: size, tracking, fillColor: color, justification: "center" } });
  const key = (layer, property, pairs, interpolation) =>
    add("add_keyframes", { layer, property, keys: pairs.map(([time, value]) => ({ time, value })), interpolation });
  const rect = (size, fill, position = [0, 0]) => ({ type: "rect", size, fill, position });
  const dot = (size, fill, position = [0, 0]) => ({ type: "ellipse", size, fill, position });
  const track = (start, stroke, strokeWidth) => ({ type: "path", closed: false,
    vertices: range(121, i => orbit(start + i * 1.5)), stroke, strokeWidth, fill: false, lineCap: "round" });

  shapes("Midnight", [800, 450], rect([1600, 900], ink));
  shapes("Stars", [0, 0], ...range(56, i => dot(1.5 + i % 3, i % 2 ? "#514878" : "#706295",
    [64 + (i * 211) % 1472, 119 + (i * 137) % 540])));

  // Stagger the rings in space and rotate the whole form in perspective.
  const hues = ["#352783", "#4736AD", "#5B46DD", "#755BFF", "#9786FF", "#B9ACFF",
    "#E0CCFF", "#FFB1B7", "#FF886B", "#FF6749"];
  for (let i = 0; i < 3; i++) {
    const layer = "Wave " + (i + 1);
    shapes(layer, [cx, cy], ...range(10, j => {
      const n = i * 10 + j;
      return { type: "ellipse", size: [178 + 58 * Math.sin(n * 0.17), 552 - n * 1.6],
        position: [(n - 14.5) * 12, 0], groupRotation: n * 4.6 - 68, fill: false,
        stroke: hues[Math.floor(n / 3)], strokeWidth: 5.5 };
    }));
    key(layer, "Rotation", range(7, k => [k * 2, -17 + (k % 2) * (24 - 6 * i)]), "easy_ease");
  }
  shapes("Far orbit", [cx, cy], track(180, lilac, 2));

  // Two identical arcs let the satellite pass behind the title on the far side.
  function satellite(front) {
    const name = front ? "Satellite near" : "Satellite far";
    shapes(name, [cx, cy], dot(16, white, [-10, -10]), dot(54, lime), dot(64, ink));
    const points = range(12 * fps + 1, i => {
      const a = 136 - i * 360 / (fps * 4);
      const [x, y] = orbit(a);
      return { t: i + "f", pos: [cx + x, cy + y], depth: Math.sin(radians(a)) };
    });
    const samples = points.filter((_, i) => i % 3 === 0);
    key(name, "Position", samples.map(p => [p.t, p.pos]));
    key(name, "Scale", samples.map(p => [p.t, 83 + p.depth * 33]));
    key(name, "Opacity", points.filter((p, i) => i === 0 || (points[i - 1].depth >= 0) !== (p.depth >= 0))
      .map(p => [p.t, (p.depth >= 0) === front ? 100 : 0]), "hold");
  }
  satellite(false);
  const letters = "ORBIT";
  const centers = [472, 678, 873, 1004, 1136];
  for (let i = 0; i < letters.length; i++) {
    const x = centers[i], layer = "Type " + letters[i];
    text(layer, letters[i], [x, cy], 269, white, "Arial-Black");
    const positions = [[0, [x, cy]]];
    for (const start of [1.4, 5.4, 9.4]) {
      const t = start + i * 2 / fps;
      positions.push([t, [x, cy]], [t + 0.34, [x, cy - 70]], [t + 0.72, [x, cy + 13]], [t + 0.95, [x, cy]]);
    }
    key(layer, "Position", positions, "easy_ease");
  }
  shapes("Near orbit", [cx, cy], track(0, lime, 3.5), track(0, ink, 9));
  satellite(true);
  for (const [index, [x, y, r]] of [[213, 229, 32], [1284, 544, 23], [1117, 144, 13]].entries()) {
    const layer = "Spark " + (index + 1);
    shapes(layer, [x, y], { type: "star", points: 4, outerRadius: r, innerRadius: r * 0.27, fill: lime });
    key(layer, "Rotation", [[0, 0], [12, 270]]);
    key(layer, "Scale", range(13, i => [i, (i + index) % 2 ? 46 : 100]), "easy_ease");
  }

  // Titles and a three-step guide stay legible when the loop is embedded in a README.
  shapes("Keyframe mark", [88, 72], ...[0, 1, 2].map(i => ({
    ...rect([22, 22], ["#7761FF", lilac, lime][i], [i * 15, 0]), groupRotation: 45
  })));
  text("Product", "AE MCP Pro", [266, 72], 39, white, "Arial-BoldMT", -28);
  text("Host", "Adobe After Effects", [1224, 72], 31, white, "Arial-BoldMT", -20);
  text("Tool count", "216 tools", [1458, 72], 31, lime);
  shapes("Divider", [1380, 73], rect([2, 34], "#5A507C"));
  const steps = [
    ["01    PROMPT", "Animate a satellite around ORBIT."],
    ["02    KEYFRAMES", "Stagger the letters by two frames."],
    ["03    PREVIEW", "Show me the finished loop at 24 fps."]
  ];
  for (const [i, [tag, caption]] of steps.entries()) {
    const name = "Step " + (i + 1);
    text(name, tag, [236, 763], 27, lime, "Arial-BoldMT", 60);
    text(name + " caption", caption, [948, 763], 44, white, "Arial-BoldMT", -18);
    add("set_layer_timing", { layers: [name, name + " caption"], inPoint: 4 * i, outPoint: 4 * i + 4 });
  }
  shapes("Ruler", [800, 842], rect([1456, 2], "#5A507C"),
    ...range(49, i => rect([2, i % 4 === 0 ? 20 : 8], "#897FAF", [-728 + 1456 * i / 48, 0])));
  shapes("Playhead", [72, 842], { ...rect([18, 18], lime), groupRotation: 45 });
  key("Playhead", "Position", [[0, [72, 842]], [12, [1528, 842]]]);
  return commands;
}

export async function buildOrbit(call, open = true) {
  const comp = await call("create_comp", { name: "ORBIT", width: 1600, height: 900, frameRate: fps, duration: 12, open });
  const result = await call("batch", { commands: orbitCommands(comp.id) });
  if (result.failed) {
    const failure = result.results.find(entry => !entry.ok);
    throw Error(failure.command + " failed: " + failure.error);
  }
  return comp.id;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const client = new Client({ name: "orbit-example", version: "1.0.0" });
  const settings = ["AE_MCP_HOME", "AE_MCP_TRANSPORT", "AE_PATH"];
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../build/index.js", import.meta.url))],
    env: Object.fromEntries(settings.filter(key => process.env[key]).map(key => [key, process.env[key]]))
  }));
  async function call(name, args) {
    const res = await client.callTool({ name, arguments: args }, undefined, { timeout: 300000 });
    if (res.isError) throw Error(res.content[0].text);
    return JSON.parse(res.content[0].text);
  }
  try {
    const id = await buildOrbit(call);
    console.log("ORBIT is ready. Composition ID", id);
  } finally {
    await client.close();
  }
}
