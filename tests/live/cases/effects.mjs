// Live cases for the effects module. Fixtures: comp T_effects_A with solids T_effects_S1..S3 and null T_effects_Ctrl.
const C = "T_effects_A";
const has = (cond, msg) => (cond ? true : msg);

export default [
  {
    tool: "run_script",
    name: "setup fixtures",
    args: {
      wrapInFunction: true,
      code:
        "var p=app.project; for (var i=p.numItems;i>=1;i--){ if (p.item(i).name==='T_effects_A') { p.item(i).remove(); } }" +
        "var c=p.items.addComp('T_effects_A',320,180,1,2,30);" +
        "c.layers.addSolid([1,0,0],'T_effects_S1',320,180,1,2); c.layers.addSolid([0,1,0],'T_effects_S2',320,180,1,2);" +
        "c.layers.addSolid([0,0,1],'T_effects_S3',320,180,1,2); var n=c.layers.addNull(2); n.name='T_effects_Ctrl'; return c.numLayers;",
    },
    expect: (r) => has(r === 4, `got ${r}`),
  },
  { tool: "list_available_effects", args: { mode: "categories" }, expect: (r) => has(r.categories?.some((c) => c.category === "Blur & Sharpen"), "no Blur & Sharpen") },
  { tool: "list_available_effects", args: { search: "gaussian" }, expect: (r) => has(r.effects?.some((e) => e.matchName === "ADBE Gaussian Blur 2"), "gaussian not found") },
  { tool: "list_available_effects", args: { category: "Expression Controls" }, expect: (r) => has(r.total === 8, `total ${r.total}`) },
  {
    tool: "apply_effect",
    args: { comp: C, layers: ["T_effects_S1", "T_effects_S2"], effect: "gaussian", name: "Soft", params: { Blurriness: 12, "Repeat Edge Pixels": true } },
    expect: (r) => has(r.applied?.length === 2 && r.applied[0].effect.params.find((p) => p.name === "Blurriness").value === 12, JSON.stringify(r).slice(0, 300)),
  },
  { tool: "apply_effect", name: "ambiguous name fails", args: { comp: C, layers: "T_effects_S1", effect: "blur" }, expectError: true },
  { tool: "apply_effect", name: "unknown name fails", args: { comp: C, layers: "T_effects_S1", effect: "zzzz nothing" }, expectError: true },
  { tool: "apply_effect", args: { comp: C, layers: "T_effects_S1", effect: "ADBE Glo2", params: { "Glow Radius": 25, "Color A": "#ff8800" } }, expect: (r) => has(r.applied?.[0].effect.index === 2, "glow not index 2") },
  { tool: "list_layer_effects", args: { comp: C, layer: "T_effects_S1" }, expect: (r) => has(r.count === 2 && r.effects[1].matchName === "ADBE Glo2", JSON.stringify(r)) },
  { tool: "set_effect_params", args: { comp: C, layer: "T_effects_S1", effect: "Soft", params: { "1": 30 } }, expect: (r) => has(r.changed?.[0].value === 30, JSON.stringify(r)) },
  {
    tool: "set_effect_params",
    name: "keyframes + expression",
    args: {
      comp: C, layer: "T_effects_S1", effect: 2,
      params: { "Glow Intensity": { keyframes: [{ time: 0, value: 0.5 }, { time: "30f", value: 2 }] }, "Glow Threshold": { expression: "wiggle(2,20)" } },
    },
    expect: (r) => has(r.changed?.length === 2, JSON.stringify(r)),
  },
  {
    tool: "get_effect_params",
    args: { comp: C, layer: "T_effects_S1", effect: "glow" },
    expect: (r) => {
      const gi = r.params?.find((p) => p.name === "Glow Intensity");
      const gt = r.params?.find((p) => p.name === "Glow Threshold");
      return has(gi?.numKeys === 2 && gt?.expression === "wiggle(2,20)" && gt.max === 255, JSON.stringify(r).slice(0, 400));
    },
  },
  { tool: "toggle_effect", args: { comp: C, layer: "T_effects_S1", effect: "Soft", enabled: false }, expect: (r) => has(r.effects?.[0].enabled === false, JSON.stringify(r)) },
  { tool: "toggle_effect", name: "all on", args: { comp: C, layer: "T_effects_S1", enabled: true }, expect: (r) => has(r.effects?.every((e) => e.enabled), JSON.stringify(r)) },
  { tool: "rename_effect", args: { comp: C, layer: "T_effects_S1", effect: "Glow", newName: "Hot Glow" }, expect: (r) => has(r.name === "Hot Glow", JSON.stringify(r)) },
  { tool: "reorder_effect", args: { comp: C, layer: "T_effects_S1", effect: "Hot Glow", moveTo: 1 }, expect: (r) => has(r.order?.[0] === "Hot Glow", JSON.stringify(r)) },
  { tool: "duplicate_effect", args: { comp: C, layer: "T_effects_S1", effect: "Hot Glow", newName: "Glow Copy" }, expect: (r) => has(r.duplicates?.[0].name === "Glow Copy", JSON.stringify(r)) },
  {
    tool: "copy_effects",
    args: { comp: C, fromLayer: "T_effects_S1", toLayers: ["T_effects_S2", "T_effects_S3"], replace: true },
    expect: (r) => has(r.results?.length === 2 && r.results[0].effects.length === 3 && r.results[0].keyframes >= 2 && r.results[0].expressions >= 1, JSON.stringify(r)),
  },
  { tool: "remove_effect", args: { comp: C, layers: ["T_effects_S1"], effect: ["Glow Copy", "Soft"] }, expect: (r) => has(r.count === 2, JSON.stringify(r)) },
  { tool: "remove_effect", name: "remove all", args: { comp: C, layers: ["T_effects_S2", "T_effects_S3"], all: true }, expect: (r) => has(r.count === 6, JSON.stringify(r)) },
  {
    tool: "create_expression_controls",
    args: {
      comp: C, layer: "T_effects_Ctrl",
      controls: [
        { type: "slider", name: "Speed", value: 42 }, { type: "angle", name: "Spin", value: 90 }, { type: "checkbox", name: "On", value: true },
        { type: "color", name: "Tint", value: "#33ccff" }, { type: "point", name: "Pt", value: [10, 20] }, { type: "point3d", name: "Pt3", value: [1, 2, 3] },
        { type: "layer", name: "Target", value: "T_effects_S2" }, { type: "dropdown", name: "Mode", items: ["Calm", "Wild", "Off"], value: "Wild" },
      ],
    },
    expect: (r) => {
      const c = r.controls || [];
      const mode = c.find((x) => x.name === "Mode");
      return has(c.length === 8 && !r.warnings && mode?.params?.[0].value === 2 && c.find((x) => x.name === "Target")?.params?.[0].layerName === "T_effects_S2", JSON.stringify(r).slice(0, 500));
    },
  },
  {
    tool: "copy_effects",
    name: "copy dropdown control",
    args: { comp: C, fromLayer: "T_effects_Ctrl", toLayers: ["T_effects_S3"], effects: ["Mode"] },
    expect: (r) => has(r.results?.[0].effects?.[0].name === "Mode" && !r.results[0].skipped, JSON.stringify(r)),
  },
  { tool: "remove_effect", name: "clean S3", args: { comp: C, layers: ["T_effects_S3"], all: true }, expect: (r) => has(r.count === 1, JSON.stringify(r)) },
  ...[
    ["drop_shadow", "T_effects_S2", { color: "#ff0000", Distance: 20 }],
    ["glow", "T_effects_S2"],
    ["gaussian_blur", "T_effects_S2", { amount: 5 }],
    ["directional_blur", "T_effects_S2"],
    ["vignette", "T_effects_S2"],
    ["color_grade", "T_effects_S2", { exposure: 0.5, temperature: 20 }],
    ["black_and_white", "T_effects_S2"],
    ["tint", "T_effects_S2"],
    ["fill_color", "T_effects_S2", { Color: "#00ff00" }],
    ["stroke_outline", "T_effects_S2"],
    ["noise_grain", "T_effects_S3"],
    ["glitch", "T_effects_S3"],
    ["light_rays", "T_effects_S3"],
    ["radial_blur", "T_effects_S3"],
    ["turbulent_displace", "T_effects_S3"],
    ["echo", "T_effects_S3"],
    ["motion_tile", "T_effects_S3"],
    ["chromatic_aberration", "T_effects_S3", { amount: 10 }],
  ].map(([recipe, layer, params]) => ({
    tool: "apply_quick_effect",
    name: recipe,
    args: { comp: C, layers: [layer], recipe, ...(params ? { params } : {}) },
    expect: (r) => {
      const fx = r.results?.[0]?.effects || [];
      // stroke_outline legitimately warns that the solid has no masks
      const badWarn = (r.warnings || []).filter((w) => !/has no masks/.test(w));
      return has(fx.length >= 1 && badWarn.length === 0, JSON.stringify(r).slice(0, 400));
    },
  })),
  { tool: "list_presets", args: { search: "fade up" }, expect: (r) => has(r.total >= 1 && r.groups?.[0]?.category?.startsWith("Text"), JSON.stringify(r).slice(0, 300)) },
  {
    tool: "apply_preset",
    args: { comp: C, layers: ["T_effects_S1"], preset: "Image - Creative/Contrast - saturation" },
    expect: (r) => has(r.results?.[0]?.effectsAdded?.length >= 1, JSON.stringify(r)),
  },
  { tool: "apply_preset", name: "missing preset fails", args: { comp: C, layers: ["T_effects_S1"], preset: "no such preset xyz" }, expectError: true },
  {
    tool: "add_layer_style",
    args: { comp: C, layers: ["T_effects_S2"], style: "drop_shadow", params: { Color: "#ff0000", Distance: 15, Size: 10 } },
    expect: (r) => has(r.results?.[0]?.params?.find((p) => p.name === "Distance")?.value === 15, JSON.stringify(r).slice(0, 400)),
  },
  { tool: "add_layer_style", name: "stroke on two layers", args: { comp: C, layers: ["T_effects_S2", "T_effects_S3"], style: "stroke", params: { Color: "#ffff00", Size: 6 } }, expect: (r) => has(r.results?.length === 2 && !r.warnings, JSON.stringify(r).slice(0, 400)) },
  { tool: "add_layer_style", name: "bevel", args: { comp: C, layers: ["T_effects_S2"], style: "bevel_emboss" }, expect: (r) => has(r.results?.length === 1, JSON.stringify(r).slice(0, 300)) },
  {
    tool: "get_layer_styles",
    args: { comp: C, layer: "T_effects_S2" },
    expect: (r) => has(["drop_shadow", "bevel_emboss", "stroke"].every((s) => r.styles?.some((x) => x.style === s)), JSON.stringify(r).slice(0, 400)),
  },
];
