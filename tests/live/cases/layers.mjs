// Live cases for the layers module. Fixtures: comps T_layers_A (1920x1080, 10 s, 30 fps) and T_layers_Pre (precomp source).
const C = "T_layers_A";
const near = (a, b, eps = 0.05) => Math.abs(a - b) <= eps;
const byName = (r, n) => (r.layers || []).find((l) => l.name === n || l.layer === n);

export default [
  {
    tool: "run_script",
    name: "setup fixtures",
    args: {
      code:
        "var p=app.project; for (var i=p.numItems;i>=1;i--){ if (p.item(i).name.indexOf('T_layers_')===0) p.item(i).remove(); }" +
        "var c=p.items.addComp('T_layers_A',1920,1080,1,10,30); var n=p.items.addComp('T_layers_Pre',640,360,1,5,30);" +
        "n.layers.addSolid([1,0,0],'T_layers_inner',640,360,1,5); c.workAreaStart=0; c.workAreaDuration=10; c.numLayers",
    },
    expect: (r) => r === 0 || `got ${r}`,
  },

  // creation
  { tool: "create_solid", args: { comp: C, name: "S1", color: "#ff0000", width: 200, height: 100, position: [300, 300] },
    expect: (r) => (r.name === "S1" && r.type === "solid" && r.width === 200 && r.transform.position[0] === 300) || JSON.stringify(r) },
  { tool: "create_solid", args: { comp: C, name: "S2", color: [0, 255, 0], width: 100, height: 100, position: [900, 500], inPoint: 1 },
    expect: (r) => (r.inPoint === 1 && r.height === 100) || JSON.stringify(r) },
  { tool: "create_null", args: { comp: C, name: "N1", position: [960, 540], threeD: true },
    expect: (r) => (r.type === "null" && r.threeD === true) || JSON.stringify(r) },
  { tool: "create_adjustment_layer", args: { comp: C, name: "ADJ" },
    expect: (r) => (r.adjustmentLayer === true && r.width === 1920) || JSON.stringify(r) },
  { tool: "add_layer_from_item", args: { comp: C, item: "T_layers_Pre", time: 0.5, name: "PRE", index: 5 },
    expect: (r) => (r.type === "precomp" && r.index === 5 && r.inPoint === 0.5) || JSON.stringify(r) },
  { tool: "add_layer_from_item", name: "comp into itself fails", args: { comp: C, item: C }, expectError: true },

  // inspection
  { tool: "list_layers", args: { comp: C }, expect: (r) => r.numLayers === 5 || JSON.stringify(r) },
  { tool: "list_layers", name: "filters", args: { comp: C, type: "solid", name: "s" },
    expect: (r) => (r.matched === 2 && r.layers.every((l) => l.type === "solid")) || JSON.stringify(r) },
  { tool: "list_layers", name: "bad type fails", args: { comp: C, type: "banana" }, expectError: true },
  { tool: "get_layer_info", args: { comp: C, layer: "PRE" },
    expect: (r) => (r.sourceRect.width === 640 && r.compBounds.centerX === 960 && Array.isArray(r.effects)) || JSON.stringify(r) },
  { tool: "get_layer_bounds", args: { comp: C, layers: ["S1", "N1"], corners: true },
    expect: (r) => {
      const s1 = byName(r, "S1"), n1 = byName(r, "N1");
      return (s1.bounds.left === 200 && s1.bounds.top === 250 && s1.exact === true && n1.exact === false && !!r.union) || JSON.stringify(r);
    } },

  // duplicate / rename / delete / move
  { tool: "duplicate_layer", args: { comp: C, layer: "S1", count: 2, newName: "S1 copy #" },
    expect: (r) => (r.duplicates.length === 2 && r.duplicates[0].name === "S1 copy 1") || JSON.stringify(r) },
  { tool: "rename_layer", args: { comp: C, layer: "S1 copy 2", name: "MATTE" }, expect: (r) => r.name === "MATTE" || JSON.stringify(r) },
  { tool: "delete_layers", args: { comp: C, layers: ["S1 copy 1"] }, expect: (r) => (r.removed.length === 1 && r.numLayers === 6) || JSON.stringify(r) },
  { tool: "move_layer", args: { comp: C, layer: "MATTE", to: "bottom" }, expect: (r) => r.index === 6 || JSON.stringify(r) },
  { tool: "move_layer", name: "to index", args: { comp: C, layer: "MATTE", to: 2 }, expect: (r) => r.index === 2 || JSON.stringify(r) },
  { tool: "move_layer", name: "before", args: { comp: C, layer: "MATTE", before: "PRE" }, expect: (r) => r.index === 5 || JSON.stringify(r) },
  { tool: "move_layer", name: "after", args: { comp: C, layer: "MATTE", after: "ADJ" }, expect: (r) => r.index === 2 || JSON.stringify(r) },

  // parenting
  { tool: "set_parent", args: { comp: C, layers: ["S2"], parent: "S1" },
    expect: (r) => (r.layers[0].parent.name === "S1" && r.layers[0].position[0] === 700) || JSON.stringify(r) },
  { tool: "set_parent", name: "loop fails", args: { comp: C, layers: ["S1"], parent: "S2" }, expectError: true },
  { tool: "set_parent", name: "unparent", args: { comp: C, layers: ["S2"], parent: null },
    expect: (r) => (r.layers[0].parent === null && r.layers[0].position[0] === 900) || JSON.stringify(r) },

  // switches / blending / matte
  { tool: "set_layer_switches", args: { comp: C, layers: ["S1", "N1"], shy: true, motionBlur: true, quality: "draft", samplingQuality: "bicubic",
      frameBlendingType: "frame_mix", autoOrient: "along_path", locked: true, guideLayer: true, effectsActive: false },
    expect: (r) => (r.layers.every((l) => l.state.locked && l.state.shy && l.state.quality === "DRAFT" && !l.errors)) || JSON.stringify(r) },
  { tool: "set_layer_switches", name: "reset", args: { comp: C, layers: ["S1", "N1"], shy: false, motionBlur: false, quality: "best",
      frameBlendingType: "none", autoOrient: "off", locked: false, guideLayer: false, effectsActive: true, threeD: false },
    expect: (r) => (r.layers.every((l) => !l.state.locked && !l.state.threeD)) || JSON.stringify(r) },
  { tool: "set_blending_mode", args: { comp: C, layers: ["S1", "S2"], mode: "screen", preserveTransparency: true },
    expect: (r) => r.layers.every((l) => l.blendingMode === "SCREEN" && l.preserveTransparency) || JSON.stringify(r) },
  { tool: "set_blending_mode", name: "bad mode fails", args: { comp: C, layers: ["S1"], mode: "bogus" }, expectError: true },
  { tool: "set_track_matte", args: { comp: C, layer: "PRE", matte: "MATTE", type: "luma_inverted" },
    expect: (r) => (r.trackMatteType === "LUMA_INVERTED" && r.trackMatteLayer.name === "MATTE" && r.matteEnabled === false) || JSON.stringify(r) },
  { tool: "set_track_matte", name: "remove", args: { comp: C, layer: "PRE", type: "none" },
    expect: (r) => (r.trackMatteType === "NO_TRACK_MATTE" && r.trackMatteLayer === null) || JSON.stringify(r) },

  // timing
  { tool: "set_layer_timing", args: { comp: C, layers: ["MATTE"], startTime: 0, inPoint: 0, outPoint: "240f" },
    expect: (r) => (r.layers[0].inPoint === 0 && r.layers[0].outPoint === 8) || JSON.stringify(r) },
  { tool: "set_layer_timing", name: "out before in fails", args: { comp: C, layers: ["MATTE"], inPoint: 3, outPoint: 2 }, expectError: true },
  { tool: "split_layer", args: { comp: C, layer: "MATTE", time: "00:00:02:00", newName: "MATTE B" },
    expect: (r) => (r.first.outPoint === 2 && r.second.inPoint === 2 && r.second.outPoint === 8) || JSON.stringify(r) },
  { tool: "run_script", name: "work area 1..4", args: { code: "var c=AEMCP.getComp('T_layers_A'); c.workAreaDuration=3; c.workAreaStart=1; c.workAreaStart" } },
  { tool: "trim_layers_to_work_area", args: { comp: C, layers: ["MATTE B", "S1"] },
    expect: (r) => (r.layers.length === 2 && r.layers.every((l) => near(l.outPoint, 4))) || JSON.stringify(r) },
  { tool: "shift_layers_in_time", args: { comp: C, layers: ["S1"], offset: "-15f" },
    expect: (r) => near(r.layers[0].startTime, -0.5) || JSON.stringify(r) },
  { tool: "reverse_layer_time", args: { comp: C, layers: ["PRE"] },
    expect: (r) => (r.layers[0].stretch === -100 && r.layers[0].inPoint === 0.5 && near(r.layers[0].outPoint, 5.5, 0.01)) || JSON.stringify(r) },
  { tool: "reverse_layer_time", name: "back", args: { comp: C, layers: ["PRE"] },
    expect: (r) => (r.layers[0].stretch === 100 && r.layers[0].startTime === 0.5) || JSON.stringify(r) },
  { tool: "enable_time_remap", args: { comp: C, layers: ["PRE"] }, expect: (r) => r.layers[0].timeRemapEnabled === true || JSON.stringify(r) },
  { tool: "enable_time_remap", name: "solid fails", args: { comp: C, layers: ["S2"] }, expectError: true },
  { tool: "freeze_frame", args: { comp: C, layer: "PRE", time: 2, extendToCompEnd: true },
    expect: (r) => (r.timeRemapKeys === 1 && near(r.frozenSourceTime, 1.5) && r.outPoint === 10) || JSON.stringify(r) },

  // transform & geometry
  { tool: "set_transform", args: { comp: C, layers: ["S1"], position: [500, 400], scale: 50, rotation: 30 },
    expect: (r) => (r.layers[0].transform.scale[0] === 50 && r.layers[0].transform.rotation === 30) || JSON.stringify(r) },
  { tool: "set_transform", name: "keyframe", args: { comp: C, layers: ["S1"], opacity: 50, time: 1 },
    expect: (r) => r.keyframeTime === 1 || JSON.stringify(r) },
  { tool: "set_transform", name: "relative", args: { comp: C, layers: ["S1"], position: [10, -10], relative: true },
    expect: (r) => (r.layers[0].transform.position[0] === 510 && r.layers[0].transform.position[1] === 390) || JSON.stringify(r) },
  { tool: "set_transform", name: "anchor off-center", args: { comp: C, layers: ["S1"], anchorPoint: [0, 0] }, save: "s1before" },
  { tool: "get_layer_bounds", name: "S1 before", args: { comp: C, layers: ["S1"] }, save: "b1" },
  { tool: "center_anchor_point", args: { comp: C, layers: ["S1"] },
    expect: (r) => (r.layers[0].anchorPoint[0] === 100 && r.layers[0].anchorPoint[1] === 50) || JSON.stringify(r) },
  { tool: "get_layer_bounds", name: "S1 did not move", args: { comp: C, layers: ["S1"] },
    expect: (r, v) => (near(r.layers[0].bounds.left, v.b1.layers[0].bounds.left) && near(r.layers[0].bounds.top, v.b1.layers[0].bounds.top)) || JSON.stringify(r) },
  { tool: "center_layers", args: { comp: C, layers: ["S1", "S2"] } },
  { tool: "get_layer_bounds", name: "centered", args: { comp: C, layers: ["S1", "S2"] },
    expect: (r) => r.layers.every((l) => near(l.bounds.centerX, 960) && near(l.bounds.centerY, 540)) || JSON.stringify(r) },
  { tool: "create_solid", name: "3D fixture", args: { comp: C, name: "T3D", width: 200, height: 200, color: "#0000ff" } },
  { tool: "set_layer_switches", name: "3D on", args: { comp: C, layers: ["T3D"], threeD: true } },
  { tool: "set_transform", name: "3D transform", args: { comp: C, layers: ["T3D"], position: [300, 200, 400], yRotation: 40, xRotation: 10 } },
  { tool: "center_layers", name: "3D center", args: { comp: C, layers: ["T3D"] } },
  { tool: "get_layer_bounds", name: "3D centered", args: { comp: C, layers: ["T3D"] },
    expect: (r) => (r.layers[0].exact === false && near(r.layers[0].bounds.centerX, 960, 0.5) && near(r.layers[0].bounds.centerY, 540, 0.5)) || JSON.stringify(r) },
  { tool: "reset_transform", args: { comp: C, layers: ["T3D"] },
    expect: (r) => (r.layers[0].transform.position[0] === 960 && r.layers[0].transform.anchorPoint[0] === 100) || JSON.stringify(r) },

  // align / distribute / fit
  { tool: "create_solid", name: "A1", args: { comp: C, name: "A1", width: 100, height: 100, position: [200, 300] } },
  { tool: "create_solid", name: "A2", args: { comp: C, name: "A2", width: 200, height: 50, position: [700, 500] } },
  { tool: "create_solid", name: "A3", args: { comp: C, name: "A3", width: 50, height: 150, position: [1500, 800] } },
  { tool: "align_layers", args: { comp: C, layers: ["A1", "A2", "A3"], edge: "top" },
    expect: (r) => (r.relativeTo === "selection" && byName(r, "A2").position[1] === 275 && byName(r, "A3").position[1] === 325) || JSON.stringify(r) },
  { tool: "align_layers", name: "right of comp", args: { comp: C, layers: ["A1"], edge: "right", relativeTo: "comp" },
    expect: (r) => byName(r, "A1").position[0] === 1870 || JSON.stringify(r) },
  { tool: "set_transform", name: "A1 back", args: { comp: C, layers: ["A1"], position: [200, 300] } },
  { tool: "distribute_layers", args: { comp: C, layers: ["A3", "A1", "A2"], axis: "horizontal" },
    expect: (r) => byName(r, "A2").position[0] === 850 || JSON.stringify(r) },
  { tool: "distribute_layers", name: "gap", args: { comp: C, layers: ["A3", "A1", "A2"], by: "gap" },
    expect: (r) => byName(r, "A2").position[0] === 862.5 || JSON.stringify(r) },
  { tool: "fit_layer_to_comp", args: { comp: C, layers: ["A3"], mode: "fit" },
    expect: (r) => (r.layers[0].scale[0] === 720 && r.layers[0].position[0] === 960) || JSON.stringify(r) },
  { tool: "fit_layer_to_comp", name: "stretch", args: { comp: C, layers: ["A1"], mode: "stretch", center: false },
    expect: (r) => (r.layers[0].scale[0] === 1920 && r.layers[0].scale[1] === 1080) || JSON.stringify(r) },

  // sequencing
  { tool: "set_layer_timing", name: "A* 2s long", args: { comp: C, layers: ["A1", "A2", "A3"], startTime: 0, inPoint: 0, outPoint: 2 } },
  { tool: "sequence_layers", args: { comp: C, layers: ["A1", "A2", "A3"], overlap: "15f", startAt: 0 },
    expect: (r) => (r.layers[1].inPoint === 1.5 && r.layers[2].inPoint === 3) || JSON.stringify(r) },
  { tool: "stagger_layers", args: { comp: C, layers: ["A1", "A2", "A3"], offset: "6f", startAt: 1 },
    expect: (r) => (r.layers[0].inPoint === 1 && near(r.layers[2].inPoint, 1.4)) || JSON.stringify(r) },
  { tool: "sort_layers", args: { comp: C, layers: ["A1", "A2", "A3"], by: "name", descending: true },
    expect: (r) => r.layers.map((l) => l.name).join(",") === "A3,A2,A1" || JSON.stringify(r) },

  // selection / label / comment / source
  { tool: "select_layers", args: { comp: C, layers: ["A1", "A3"] }, expect: (r) => r.selected.length === 2 || JSON.stringify(r) },
  { tool: "list_layers", name: "selectedOnly", args: { comp: C, selectedOnly: true }, expect: (r) => r.matched === 2 || JSON.stringify(r) },
  { tool: "deselect_all_layers", args: { comp: C }, expect: (r) => r.deselected === 2 || JSON.stringify(r) },
  { tool: "set_layer_label", args: { comp: C, layers: ["A1"], label: "sea foam" }, expect: (r) => r.label === 7 || JSON.stringify(r) },
  { tool: "set_layer_label", name: "bad label fails", args: { comp: C, layers: ["A1"], label: "mauve" }, expectError: true },
  { tool: "set_layer_comment", args: { comp: C, layers: ["A1"], comment: "hello" }, expect: (r) => r.layers[0].comment === "hello" || JSON.stringify(r) },
  { tool: "replace_layer_source", args: { comp: C, layer: "A3", item: "T_layers_Pre" },
    expect: (r) => (r.type === "precomp" && r.source.name === "T_layers_Pre" && r.previousSource.name === "A3") || JSON.stringify(r) },
  { tool: "replace_layer_source", name: "self fails", args: { comp: C, layer: "A3", item: C }, expectError: true },

  // locked delete guard + cleanup
  { tool: "set_layer_switches", name: "lock A2", args: { comp: C, layers: ["A2"], locked: true } },
  { tool: "delete_layers", name: "locked refused", args: { comp: C, layers: ["A2"] }, expectError: true },
  { tool: "delete_layers", name: "force", args: { comp: C, layers: ["A2"], force: true }, expect: (r) => r.removed[0].name === "A2" || JSON.stringify(r) },
];
