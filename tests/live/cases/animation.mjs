// Live cases for the animation module (properties, keyframes, easing, expressions).
// Fixtures: comp T_animation_A (640x360, 30 fps, 10 s) with solids T_animation_S1..S3, a Gaussian Blur on S1,
// and a second comp T_animation_B with solid T_animation_B1 (cross-comp copy/link).
const C = "T_animation_A";
const S1 = "T_animation_S1";
const S2 = "T_animation_S2";
const S3 = "T_animation_S3";
const t = (layer, property, extra = {}) => ({ comp: C, layer, property, ...extra });
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

export default [
  {
    tool: "run_script",
    name: "setup animation fixtures",
    args: {
      wrapInFunction: true,
      code:
        "var p=app.project; for (var i=p.numItems;i>=1;i--){ var it=p.item(i); if (it instanceof CompItem && it.name.indexOf('T_animation_')===0){ it.remove(); } }" +
        "var c=p.items.addComp('T_animation_A',640,360,1,10,30);" +
        "c.layers.addSolid([0,0,1],'T_animation_S3',100,100,1); c.layers.addSolid([0,1,0],'T_animation_S2',100,100,1);" +
        "var s=c.layers.addSolid([1,0,0],'T_animation_S1',100,100,1); s.property('ADBE Effect Parade').addProperty('ADBE Gaussian Blur 2');" +
        "var b=p.items.addComp('T_animation_B',320,180,1,5,30); b.layers.addSolid([1,1,0],'T_animation_B1',50,50,1);" +
        "return c.numLayers;",
    },
    expect: (r) => r === 3 || `got ${r}`,
  },

  // ---- properties
  { tool: "get_property", args: t(S1, "Position"), expect: (r) => (r.value?.[0] === 320 && r.isSpatial === true) || JSON.stringify(r) },
  { tool: "set_property", args: t(S1, "Effects/Gaussian Blur/Blurriness", { value: 12 }), expect: (r) => r.value === 12 || JSON.stringify(r) },
  { tool: "set_property", name: "opacity scalar", args: t(S2, "Opacity", { value: 50 }), expect: (r) => r.value === 50 || JSON.stringify(r) },
  { tool: "list_properties", args: { comp: C, layer: S1, path: "Transform", includeValues: true }, expect: (r) => r.properties.some((p) => p.name === "Position") || "no Position" },
  {
    tool: "list_properties",
    name: "onlyModified",
    args: { comp: C, layer: S1, onlyModified: true },
    expect: (r) => JSON.stringify(r).includes("Blurriness") || JSON.stringify(r),
  },

  // ---- keyframes
  {
    tool: "add_keyframes",
    args: t(S1, "Position", { keys: [{ time: 0, value: [100, 100] }, { time: 1, value: [500, 200], interpolation: "easy_ease" }, { time: "60f", value: [300, 300], easeIn: { speed: 0, influence: 75 } }] }),
    expect: (r) => (r.numKeys === 3 && r.addedIndexes.join() === "1,2,3") || JSON.stringify(r),
  },
  { tool: "add_keyframes", name: "scale 2 keys", args: t(S1, "Scale", { keys: [{ time: 0, value: 50 }, { time: 1, value: [120, 80] }] }), expect: (r) => r.numKeys === 2 || JSON.stringify(r) },
  { tool: "set_property", name: "static on keyed prop fails", args: t(S1, "Scale", { value: 100 }), expectError: true },
  { tool: "set_property", name: "atTime adds a key", args: t(S1, "Scale", { value: 100, atTime: 0.5 }), expect: (r) => r.numKeys === 3 || JSON.stringify(r) },
  {
    tool: "get_keyframes",
    args: t(S1, "Position"),
    expect: (r) => (r.keyframes.length === 3 && near(r.keyframes[2].inEase[0].influence, 75) && r.keyframes[1].inInterpolation === "bezier") || JSON.stringify(r).slice(0, 400),
  },
  { tool: "list_properties", name: "onlyAnimated", args: { comp: C, layer: S1, onlyAnimated: true }, expect: (r) => (JSON.stringify(r).includes("Transform/Scale") && JSON.stringify(r).includes("Transform/Position")) || JSON.stringify(r) },
  { tool: "sample_property", args: t(S1, "Position", { times: [0, 1, 2] }), expect: (r) => (r.samples.length === 3 && r.samples[1].value[0] === 500) || JSON.stringify(r) },
  {
    tool: "update_keyframe",
    args: t(S1, "Position", { index: 2, value: [400, 150], newTime: 1.5 }),
    expect: (r) => (r.keys[1].time === 1.5 && r.keys[1].value[0] === 400 && r.keys[1].interp === "bezier/bezier") || JSON.stringify(r),
  },
  { tool: "update_keyframe", name: "by time -> hold", args: t(S1, "Position", { time: "1.5s", interpolation: "hold" }), expect: (r) => r.keys[1].interp === "hold/hold" || JSON.stringify(r) },
  { tool: "set_keyframe_interpolation", args: t(S1, "Position", { keys: "all", inType: "bezier", outType: "linear" }), expect: (r) => r.keys.every((k) => k.interp === "bezier/linear") || JSON.stringify(r) },
  { tool: "set_keyframe_ease", args: t(S1, "Scale", { keys: [1, 3], preset: "easy_ease_out" }), expect: (r) => (r.eases[0].outEase.length === 3 && near(r.eases[0].outEase[0].influence, 33.333)) || JSON.stringify(r) },
  { tool: "set_keyframe_ease", name: "custom", args: t(S1, "Scale", { keys: [2], inInfluence: 80, inSpeed: [10, 20, 0], outInfluence: 50 }), expect: (r) => (near(r.eases[0].inEase[1].speed, 20) && near(r.eases[0].outEase[0].influence, 50)) || JSON.stringify(r) },
  { tool: "set_spatial_interpolation", args: t(S1, "Position", { keys: [2], type: "auto_bezier", roving: true }), expect: (r) => (r.spatial[0].autoBezier === true && r.spatial[0].roving === true) || JSON.stringify(r) },
  { tool: "set_spatial_interpolation", name: "tangent", args: t(S1, "Position", { keys: [1], outTangent: [50, 0] }), expect: (r) => r.spatial[0].outTangent[0] === 50 || JSON.stringify(r) },
  { tool: "shift_keyframes", args: t(S1, "Position", { offset: "15f" }), expect: (r) => (r.keys[0].time === 0.5 && r.keys[2].time === 2.5) || JSON.stringify(r) },
  { tool: "scale_keyframe_timing", args: t(S1, "Position", { factor: 2 }), expect: (r) => (r.keys[0].time === 0.5 && r.keys[2].time === 4.5) || JSON.stringify(r) },
  {
    tool: "get_keyframes",
    name: "attributes survive moves",
    args: t(S1, "Position", { keys: [1] }),
    expect: (r) => (r.keyframes[0].outSpatialTangent[0] === 50 && r.keyframes[0].outInterpolation === "linear") || JSON.stringify(r),
  },
  {
    tool: "copy_keyframes",
    args: { ...t(S1, "Position"), targetLayers: [S2, S3], pasteAt: 1, replace: true },
    expect: (r) => (r.targets.length === 2 && r.targets[0].numKeys === 3 && r.timeOffset === 0.5) || JSON.stringify(r),
  },
  { tool: "copy_keyframes", name: "cross comp", args: { ...t(S1, "Scale"), targetComp: "T_animation_B", targetLayers: ["T_animation_B1"] }, expect: (r) => r.targets[0].numKeys === 3 || JSON.stringify(r) },
  { tool: "remove_keyframes", args: t(S3, "Position", { keys: { start: 1.5, end: 10 } }), expect: (r) => (r.removed === 2 && r.numKeys === 1) || JSON.stringify(r) },
  { tool: "remove_keyframes", name: "all", args: t(S3, "Position"), expect: (r) => r.numKeys === 0 || JSON.stringify(r) },
  { tool: "animate_property", args: t(S3, "Rotation", { from: 0, to: 90, startTime: 0, endTime: 1 }), expect: (r) => (r.numKeys === 2 && r.keys[1].value === 90 && r.keys[0].interp === "bezier/bezier") || JSON.stringify(r) },

  // ---- quick presets
  { tool: "quick_animate", args: { comp: C, layers: [S3], preset: "fade_in", duration: 0.5 }, expect: (r) => r.results[0].created[0].keyTimes.length === 2 || JSON.stringify(r) },
  { tool: "quick_animate", name: "fade_out", args: { comp: C, layers: [S3], preset: "fade_out" }, expect: (r) => r.results[0].created[0].keyTimes[1] === 10 || JSON.stringify(r) },
  { tool: "quick_animate", name: "scale_pop", args: { comp: C, layers: [S3], preset: "scale_pop", start: 2 }, expect: (r) => r.results[0].created[0].keyTimes.length === 3 || JSON.stringify(r) },
  { tool: "quick_animate", name: "slide_in stagger", args: { comp: C, layers: [S2, S3], preset: "slide_in", direction: "right", start: 3, stagger: 0.2 }, expect: (r) => (r.results.length === 2 && r.results[1].start === 3.2) || JSON.stringify(r) },
  { tool: "quick_animate", name: "slide_out", args: { comp: C, layers: [S3], preset: "slide_out", direction: "up", start: 5 }, expect: (r) => r.results[0].created.length >= 1 || JSON.stringify(r) },
  { tool: "quick_animate", name: "spin", args: { comp: C, layers: [S3], preset: "spin", start: 6, turns: 2 }, expect: (r) => r.results[0].created[0].keyTimes.length === 2 || JSON.stringify(r) },
  { tool: "quick_animate", name: "bounce", args: { comp: C, layers: [S2], preset: "bounce", start: 6 }, expect: (r) => r.results[0].created[0].keyTimes.length === 6 || JSON.stringify(r) },
  { tool: "quick_animate", name: "pulse", args: { comp: C, layers: [S2], preset: "pulse", start: 0 }, expect: (r) => (r.results[0].created[0].expression || "").includes("loopOut") || JSON.stringify(r) },
  { tool: "separate_dimensions", args: { comp: C, layer: S1 }, expect: (r) => (r.dimensionsSeparated === true && r.followers.length >= 2) || JSON.stringify(r) },
  { tool: "quick_animate", name: "wiggle_position on separated", args: { comp: C, layers: [S1], preset: "wiggle_position" }, expect: (r) => (r.results[0].created.length >= 2 && !r.results[0].created[0].expressionError) || JSON.stringify(r) },
  { tool: "separate_dimensions", name: "join back", args: { comp: C, layer: S1, separated: false }, expect: (r) => r.dimensionsSeparated === false || JSON.stringify(r) },

  // ---- expressions
  { tool: "set_expression", args: t(S3, "Opacity", { expression: "50 + 10" }), expect: (r) => (r.valueNow === 60 && !r.expressionError) || JSON.stringify(r) },
  { tool: "set_expression", name: "broken expression reports error", args: t(S2, "Rotation", { expression: "thisIsNotDefined * 2" }), expect: (r) => !!r.expressionError || JSON.stringify(r) },
  { tool: "get_expressions", args: { comp: C }, expect: (r) => (r.count >= 3 && r.withErrors >= 1) || JSON.stringify(r) },
  { tool: "enable_expression", args: t(S3, "Opacity", { enabled: false }), expect: (r) => r.expressionEnabled === false || JSON.stringify(r) },
  { tool: "enable_expression", name: "toggle", args: t(S3, "Opacity"), expect: (r) => r.expressionEnabled === true || JSON.stringify(r) },
  { tool: "remove_expression", args: { comp: C, layer: S2, property: "Rotation" }, expect: (r) => r.removed.length === 1 || JSON.stringify(r) },
  { tool: "set_expressions_bulk", args: { comp: C, layers: [S2, S3], property: "Rotation", expression: "time * 10" }, expect: (r) => (r.problems === 0 && r.count === 2) || JSON.stringify(r) },
  { tool: "add_wiggle", args: t(S3, "Position", { frequency: 3, amplitude: 40, axes: "x", seed: 7 }), expect: (r) => (r.expression.includes("on = [1, 0") && !r.expressionError) || JSON.stringify(r) },
  { tool: "add_loop", args: t(S1, "Scale", { type: "pingpong" }), expect: (r) => (r.expression.includes("loopOut(\"pingpong\"") && !r.expressionError) || JSON.stringify(r) },
  { tool: "add_loop", name: "in_out", args: t(S1, "Position", { type: "cycle", direction: "in_out" }), expect: (r) => !r.expressionError || JSON.stringify(r) },
  { tool: "link_properties", args: t(S2, "Opacity", { sourceLayer: S1, sourceProperty: "Effects/Gaussian Blur/Blurriness", multiplier: 2, offset: 10 }), expect: (r) => (r.valueNow === 34 && !r.expressionError) || JSON.stringify(r) },
  { tool: "link_properties", name: "scale from rotation (1D -> 2D)", args: t(S2, "Scale", { sourceLayer: S3, sourceProperty: "Rotation" }), expect: (r) => !r.expressionError || JSON.stringify(r) },
  { tool: "add_wiggle", name: "all axes", args: t(S2, "Rotation", { frequency: 1, amplitude: 5 }), expect: (r) => (r.expression.startsWith("wiggle(") && !r.expressionError) || JSON.stringify(r) },
  {
    tool: "link_properties",
    name: "position follow with offset",
    args: t(S3, "Position", { sourceLayer: S1, sourceProperty: "Position", offset: [10, 20], multiplier: 1 }),
    expect: (r) => (!r.expressionError && Array.isArray(r.valueNow)) || JSON.stringify(r),
  },
  { tool: "link_properties", name: "cross-comp position", args: t(S2, "Anchor Point", { sourceComp: "T_animation_B", sourceLayer: "T_animation_B1", sourceProperty: "Position" }), expect: (r) => (!r.expressionError && r.expression.includes("comp(")) || JSON.stringify(r) },
  {
    tool: "convert_expression_to_keyframes",
    args: t(S3, "Rotation", { startTime: 0, endTime: 1, stepFrames: 5 }),
    expect: (r) => (r.baked === 7 && r.numKeys === 7 && r.keys[6].value === 10) || JSON.stringify(r),
  },
  { tool: "remove_expression", name: "all on layer", args: { comp: C, layer: S1, all: true }, expect: (r) => r.removed.length >= 2 || JSON.stringify(r) },
  { tool: "get_expressions", name: "single layer", args: { comp: C, layer: S1 }, expect: (r) => r.count === 0 || JSON.stringify(r) },
];
