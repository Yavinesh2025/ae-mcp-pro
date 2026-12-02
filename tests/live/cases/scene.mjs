// Live cases for the scene module: cameras, lights, materials, rigs, renderer, markers, audio, time.
// Fixtures: comps T_scene_A (3D), T_scene_B (rig + markers), T_scene_C (start timecode 01:00:00:00), T_scene_Audio (WAV).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const filesDir = path.join(root, "build-dev", "scene-files");
const wav = path.join(filesDir, "T_scene_beats.wav");

// 4 s mono 16-bit 44.1 kHz WAV with a decaying kick every 0.5 s starting at 0.25 s (8 beats, 120 BPM).
function writeBeatsWav(file) {
  const sr = 44100, secs = 4, n = sr * secs, data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0.01 * Math.sin(2 * Math.PI * 220 * t);
    for (let b = 0.25; b < secs; b += 0.5) {
      const dt = t - b;
      if (dt >= 0 && dt < 0.12) v += 0.9 * Math.exp(-dt * 40) * Math.sin(2 * Math.PI * (80 + 200 * Math.exp(-dt * 30)) * dt);
    }
    data.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
if (!fs.existsSync(wav)) writeBeatsWav(wav);
const wavPath = wav.replace(/\\/g, "/");

const setup =
  "var p=app.project; var names=['T_scene_A','T_scene_B','T_scene_C','T_scene_Audio'];" +
  "for(var i=p.numItems;i>=1;i--){var it=p.item(i); for(var j=0;j<names.length;j++){ if(it.name===names[j]){ it.remove(); break; } } }" +
  "var a=p.items.addComp('T_scene_A',640,360,1,4,30); a.layers.addSolid([1,1,1],'T_scene_floor',600,600,1); a.layers.addSolid([0.2,0.5,1],'T_scene_card',200,200,1);" +
  "var b=p.items.addComp('T_scene_B',640,360,1,4,30); b.layers.addSolid([1,0,0],'T_scene_box',100,100,1).threeDLayer=true;" +
  "var c=p.items.addComp('T_scene_C',640,360,1,4,30); c.displayStartTime=3600;" +
  "var d=p.items.addComp('T_scene_Audio',640,360,1,4,30);" +
  "var f=p.importFile(new ImportOptions(new File(args.wav))); f.name='T_scene_beats.wav'; d.layers.add(f); 'ok';";

const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

export default [
  {
    tool: "run_script",
    name: "scene fixtures",
    args: { code: setup.replace(/'ok';$/, "return 'ok';"), wrapInFunction: true, args: { wav: wavPath } },
    expect: (r) => r === "ok" || `setup: ${JSON.stringify(r)}`,
  },

  /* cameras */
  {
    tool: "create_camera",
    args: { comp: "T_scene_A", name: "Cam35", preset: "35mm", depthOfField: true, aperture: 40 },
    expect: (r) => (r.cameraType === "two-node" && near(r.focalLengthMm, 35) && r.options["Depth of Field"] === 1) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "create_camera",
    name: "one-node",
    args: { comp: "T_scene_A", name: "CamFree", preset: 135, oneNode: true, position: [320, 180, -1500] },
    expect: (r) => (r.cameraType === "one-node" && near(r.options.Zoom, 2400)) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "set_camera_options",
    args: { comp: "T_scene_A", camera: "Cam35", focalLength: 80, irisShape: "Hexagon", blurLevel: 150, options: { "Iris Rotation": 30 } },
    expect: (r) => (r.options["Iris Shape"] === 5 && r.options["Blur Level"] === 150 && near(r.focalLengthMm, 80)) || JSON.stringify(r.options),
  },
  /* lights */
  {
    tool: "create_light",
    args: { comp: "T_scene_A", type: "spot", name: "Key", color: "#ffcc88", intensity: 120, coneAngle: 60, castsShadows: true, shadowDiffusion: 20, falloff: "Smooth" },
    expect: (r) => (r.lightType === "spot" && r.options.Intensity === 120 && r.options["Casts Shadows"] === 1 && r.options.Falloff === 2) || JSON.stringify(r.options),
  },
  { tool: "create_light", name: "ambient", args: { comp: "T_scene_A", type: "ambient", name: "Amb", intensity: 20 }, expect: (r) => r.lightType === "ambient" || r.lightType },
  {
    tool: "set_light_options",
    args: { comp: "T_scene_A", light: "Key", intensity: 90, shadowDarkness: 60, position: [100, 50, -600] },
    expect: (r) => (r.options.Intensity === 90 && r.position[2] === -600) || JSON.stringify(r),
  },
  {
    tool: "set_material_options",
    args: { comp: "T_scene_A", layers: ["T_scene_card", "T_scene_floor"], castsShadows: "on", acceptsLights: true, diffuse: 70, metal: 50 },
    expect: (r) => (r.layers.length === 2 && r.layers[0].threeD === true && r.layers[0].material["Casts Shadows"] === 1 && r.layers[0].material.Diffuse === 70) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "point_camera_at",
    args: { comp: "T_scene_A", camera: "CamFree", target: "T_scene_card", link: true },
    expect: (r) => (r.cameraType === "two-node" && r.linked === true) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "point_camera_at",
    name: "light at point",
    args: { comp: "T_scene_A", camera: "Key", point: [300, 200, 10] },
    expect: (r) => (r.pointOfInterest[0] === 300 && r.pointOfInterest[2] === 10) || JSON.stringify(r.pointOfInterest),
  },
  /* rigs */
  {
    tool: "create_camera_rig",
    args: { comp: "T_scene_B", distance: 800 },
    expect: (r) => (r.rig.name === "Camera Control" && r.camera.parent && r.camera.parent.name === "Camera Control" && r.camera.cameraType === "one-node") || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "orbit_camera",
    args: { comp: "T_scene_B", degrees: 180, duration: 2, ease: "ease" },
    expect: (r) => (r.createdRig === false && r.to - r.from === 180 && r.endTime === 2) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "orbit_camera",
    name: "creates rig",
    args: { comp: "T_scene_C", degrees: -90, axis: "x", loop: true },
    expect: (r) => (r.createdRig === true && r.axis === "x" && r.to === -90) || JSON.stringify(r).slice(0, 300),
  },
  /* renderer */
  { tool: "set_comp_renderer", name: "list", args: { comp: "T_scene_A" }, expect: (r) => (r.available.length >= 1 && r.rendererName === "classic_3d") || JSON.stringify(r) },
  { tool: "set_comp_renderer", args: { comp: "T_scene_A", renderer: "advanced_3d" }, expect: (r) => r.rendererName === "advanced_3d" || JSON.stringify(r) },
  { tool: "set_comp_renderer", name: "bad name", args: { comp: "T_scene_A", renderer: "bogus" }, expectError: true },
  { tool: "set_comp_renderer", name: "back to classic", args: { comp: "T_scene_A", renderer: "classic" }, expect: (r) => r.rendererName === "classic_3d" || JSON.stringify(r) },
  /* markers */
  {
    tool: "add_comp_marker",
    args: { comp: "T_scene_B", time: 1, comment: "Intro", duration: 0.5, chapter: "Ch1", url: "https://example.com", label: 3, protectedRegion: true },
    expect: (r) => (r.added === 1 && r.markers[0].comment === "Intro" && r.markers[0].label === 3 && r.markers[0].protectedRegion === true) || JSON.stringify(r),
  },
  {
    tool: "add_layer_marker",
    args: { comp: "T_scene_B", layer: "T_scene_box", time: "15f", comment: "hit", label: 9 },
    expect: (r) => (r.owner === "layer" && r.markers[0].time === 0.5) || JSON.stringify(r),
  },
  {
    tool: "add_markers_bulk",
    args: { comp: "T_scene_B", markers: [{ time: 0.5, comment: "a" }, { time: "00:00:02:00", comment: "b drop" }, { time: "90f", comment: "c", duration: 0.2 }] },
    expect: (r) => (r.added === 3 && r.totalMarkers === 4) || JSON.stringify(r),
  },
  { tool: "list_markers", args: { comp: "T_scene_B" }, expect: (r) => (r.compMarkers.length === 4 && r.layers.length === 1) || JSON.stringify(r).slice(0, 300) },
  { tool: "remove_markers", name: "by comment", args: { comp: "T_scene_B", commentMatch: "DROP" }, expect: (r) => (r.removed === 1 && r.remaining === 3) || JSON.stringify(r) },
  { tool: "remove_markers", name: "by range", args: { comp: "T_scene_B", timeRange: { start: 0, end: 1.2 } }, expect: (r) => (r.removed === 2 && r.remaining === 1) || JSON.stringify(r) },
  { tool: "remove_markers", name: "no filter", args: { comp: "T_scene_B" }, expectError: true },
  { tool: "remove_markers", name: "layer all", args: { comp: "T_scene_B", layer: "T_scene_box", all: true }, expect: (r) => (r.removed === 1 && r.remaining === 0) || JSON.stringify(r) },
  /* audio */
  {
    tool: "get_audio_info",
    args: { comp: "T_scene_Audio" },
    expect: (r) => (r.audioLayers === 1 && r.layers[0].audioEnabled === true && near(r.layers[0].source.duration, 4)) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "audio_to_keyframes",
    args: { comp: "T_scene_Audio", layer: "T_scene_beats.wav" },
    expect: (r) => (r.sliders && r.sliders["Both Channels"] && r.numKeys > 60) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "detect_beats",
    args: { comp: "T_scene_Audio", threshold: 0.4, minGap: 0.3, addMarkers: true, markerLabel: 9 },
    expect: (r) => (r.count >= 6 && r.count <= 9 && r.markersAdded === r.count && near(r.beatTimes[0], 0.25, 0.1)) || JSON.stringify(r),
  },
  // fades come after the analysis: Convert Audio to Keyframes measures the levels-adjusted audio
  {
    tool: "set_audio_levels",
    args: { comp: "T_scene_Audio", layer: "T_scene_beats.wav", level: -3, fadeIn: 0.5, fadeOut: 1 },
    expect: (r) => (r.numKeys === 4 && r.keys[0].db[0] === -48 && r.keys[1].db[0] === -3) || JSON.stringify(r),
  },
  /* time */
  {
    tool: "time_convert",
    args: { comp: "T_scene_B", value: "00:00:01:15" },
    expect: (r) => (r.seconds === 1.5 && r.frames === 45 && r.timecode === "00:00:01:15") || JSON.stringify(r),
  },
  {
    tool: "time_convert",
    name: "display timecode",
    args: { comp: "T_scene_C", value: "01:00:01:00", from: "display_timecode" },
    expect: (r) => (r.seconds === 1 && r.displayTimecode === "01:00:01:00") || JSON.stringify(r),
  },
  {
    tool: "time_convert",
    name: "drop-frame",
    args: { fps: 29.97, dropFrame: true, values: [600, "00:10:00;00"] },
    expect: (r) => (r.results[0].timecode === "00:10:00;00" && r.results[1].frames === 17982) || JSON.stringify(r),
  },
];
