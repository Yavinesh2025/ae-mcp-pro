// shapes module: shape layers, contents, modifiers, SVG import, masks. Own fixtures: comp T_shapes_A.
const C = "T_shapes_A";
const L1 = "T_shapes_L1";
const SOLID = "T_shapes_solid";

export default [
  {
    tool: "run_script",
    name: "setup fixture comp + solid",
    args: {
      wrapInFunction: true,
      code:
        "var p=app.project; for(var i=p.numItems;i>=1;i--){var it=p.item(i); if(it.name.indexOf('T_shapes_')===0 && it instanceof CompItem){it.remove();}}" +
        "var c=p.items.addComp('T_shapes_A',640,360,1,4,25); c.layers.addSolid([0.2,0.3,0.4],'T_shapes_solid',640,360,1); return c.name;",
    },
    expect: (r) => r === C || `got ${r}`,
  },
  {
    tool: "create_shape_layer",
    args: {
      comp: C, name: L1, position: [320, 180],
      shapes: [
        { type: "rect", size: [200, 100], roundness: 12, fill: "#ff0000", stroke: "#ffffff", strokeWidth: 4, groupName: "Box" },
        { type: "ellipse", size: 80, position: [100, 0], fill: "#00ff00" },
        { type: "star", points: 5, outerRadius: 60, innerRadius: 25, position: [-150, 0], stroke: "#ffff00" },
        { type: "polygon", points: 6, size: 90, roundness: 10 },
        { type: "path", vertices: [[0, 0], [50, 0], [25, 40]], closed: true, fill: "#0000ff" },
      ],
    },
    expect: (r) => (r.layer?.type === "shape" && r.shapes?.length === 5 && r.shapes[0].groupPath === "Box") || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "add_shape",
    args: { comp: C, layer: L1, type: "rect", size: 40, groupPath: "Box", groupName: "Inner" },
    expect: (r) => r.groupPath === "Box/Inner" || JSON.stringify(r),
  },
  {
    tool: "add_shape_group",
    args: { comp: C, layer: L1, name: "Holder", position: [10, 10], rotation: 15 },
    expect: (r) => r.groupPath === "Holder" || JSON.stringify(r),
  },
  {
    tool: "add_fill",
    args: { comp: C, layer: L1, groupPath: "Holder", color: "#123456", opacity: 50, fillRule: "evenodd" },
    expect: (r) => r.color === "#123456" || JSON.stringify(r),
  },
  {
    tool: "add_stroke",
    args: { comp: C, layer: L1, groupPath: "Box", color: [255, 128, 0], width: 6, lineCap: "round", lineJoin: "bevel", dashes: [10, 5, 2, 5], dashOffset: 3 },
    expect: (r) => r.width === 6 || JSON.stringify(r),
  },
  {
    tool: "add_gradient_fill",
    args: { comp: C, layer: L1, groupPath: "Ellipse", type: "radial", startPoint: [0, 0], endPoint: [40, 0], colors: [{ offset: 0, color: "#ff0000" }, { offset: 1, color: "#0000ff" }] },
    expect: (r) => (r.gradientType === "radial" && r.endPoint[0] === 40 && r.colorsApplied === false) || JSON.stringify(r),
  },
  {
    tool: "add_shape_modifier",
    args: { comp: C, layer: L1, groupPath: "Star", type: "repeater", copies: 4, position: [30, 0], rotation: 20, endOpacity: 20 },
    expect: (r) => (r.type === "repeater" && r.copies === 4) || JSON.stringify(r),
  },
  {
    tool: "add_shape_modifier",
    name: "round corners at root",
    args: { comp: C, layer: L1, type: "round_corners", radius: 8 },
    expect: (r) => r.radius === 8 || JSON.stringify(r),
  },
  {
    tool: "add_shape_modifier",
    name: "bad type rejected",
    args: { comp: C, layer: L1, type: "explode" },
    expectError: true,
  },
  {
    tool: "list_shape_contents",
    args: { comp: C, layer: L1 },
    expect: (r) => (Array.isArray(r.items) && r.items.some((i) => i.name === "Box" && i.children?.some((c) => c.name === "Inner"))) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "set_shape_path",
    args: { comp: C, layer: L1, groupPath: "Path", vertices: [[0, 0], [60, 0], [60, 60], [0, 60]], time: 0 },
    expect: (r) => (r.vertexCount === 4 && r.numKeys === 1) || JSON.stringify(r),
  },
  {
    tool: "set_shape_path",
    name: "second key",
    args: { comp: C, layer: L1, groupPath: "Path", vertices: [[0, 0], [80, 0], [40, 70]], time: 1 },
    expect: (r) => r.numKeys === 2 || JSON.stringify(r),
  },
  {
    tool: "create_shape_from_svg",
    args: { comp: C, name: "T_shapes_svg_d", svg: "M10 10 h80 v80 h-80 Z M30 30 L70 30 L50 70 z", fill: "#ff00ff", fillRule: "evenodd", fitSize: 200 },
    expect: (r) => (r.created && r.paths === 2 && r.vertices === 7) || JSON.stringify(r),
  },
  {
    tool: "create_shape_from_svg",
    name: "full svg markup",
    args: {
      comp: C, name: "T_shapes_svg_icon", fitSize: 240,
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/><rect x="2" y="2" width="4" height="4" rx="1"/><polygon points="1,1 3,1 2,3"/><path d="M4 20 a 4 4 0 0 1 8 0 Q14 16 16 20 T20 20 C20 22 22 22 22 20 S 23 18 23 19"/></svg>',
    },
    expect: (r) => (r.elements === 5 && !!r.groups[0].stroke) || JSON.stringify(r),
  },
  {
    tool: "draw_on_animation",
    args: { comp: C, layer: "T_shapes_svg_icon", duration: 1.5, ease: "easy_ease" },
    expect: (r) => (r.endTime === 1.5 && r.trim?.type === "trim_paths") || JSON.stringify(r),
  },
  {
    tool: "delete_shape_content",
    args: { comp: C, layer: L1, path: "Holder" },
    expect: (r) => (r.removed?.name === "Holder" && !r.remaining.includes("Holder")) || JSON.stringify(r),
  },
  {
    tool: "add_mask",
    args: { comp: C, layer: SOLID, type: "ellipse", position: [320, 180], size: [300, 200], feather: 10, mode: "add", name: "Oval" },
    expect: (r) => (r.mask?.vertexCount === 4 && r.mask.mode === "ADD" && r.mask.name === "Oval") || JSON.stringify(r),
  },
  {
    tool: "add_mask",
    name: "rect mask default bounds subtract",
    args: { comp: C, layer: SOLID, type: "rect", bounds: [20, 20, 100, 80], roundness: 10, mode: "subtract", inverted: true, expansion: 3, opacity: 80 },
    expect: (r) => (r.mask?.vertexCount === 8 && r.mask.mode === "SUBTRACT" && r.mask.inverted === true) || JSON.stringify(r),
  },
  {
    tool: "list_masks",
    args: { comp: C, layer: SOLID },
    expect: (r) => r.count === 2 || JSON.stringify(r),
  },
  {
    tool: "set_mask_properties",
    args: { comp: C, layer: SOLID, mask: "Oval", feather: [20, 5], opacity: 60, motionBlur: "off", newName: "Oval2" },
    expect: (r) => (r.mask?.name === "Oval2" && r.mask.feather[0] === 20 && r.mask.motionBlur === "OFF") || JSON.stringify(r),
  },
  {
    tool: "set_mask_path",
    args: { comp: C, layer: SOLID, mask: 1, type: "path", vertices: [[100, 100], [300, 80], [250, 250]], time: 0 },
    expect: (r) => r.mask?.vertexCount === 3 || JSON.stringify(r),
  },
  {
    tool: "set_mask_path",
    name: "second key",
    args: { comp: C, layer: SOLID, mask: 1, type: "path", vertices: [[120, 100], [320, 90], [260, 260]], time: 1 },
    expect: (r) => r.mask?.pathKeys === 2 || JSON.stringify(r),
  },
  {
    tool: "convert_mask_to_shape",
    args: { comp: C, layer: SOLID, fill: "#ffcc00" },
    expect: (r) => (r.layer?.type === "shape" && r.groups.length === 2 && r.groups[0].animated === true) || JSON.stringify(r),
  },
  {
    tool: "delete_mask",
    args: { comp: C, layer: SOLID, mask: 2 },
    expect: (r) => (r.removed.length === 1 && r.remaining.length === 1) || JSON.stringify(r),
  },
  {
    tool: "delete_mask",
    name: "unknown mask errors",
    args: { comp: C, layer: SOLID, mask: "Nope" },
    expectError: true,
  },
];
