// Live cases for the text module. Fixtures: comp "T_text_A" (created here via run_script), layers prefixed T_.
const C = "T_text_A";
const has = (o, k) => (!!o && o[k] !== undefined) || `missing ${k}: ${JSON.stringify(o).slice(0, 300)}`;

export default [
  {
    tool: "run_script",
    name: "setup comp T_text_A",
    args: {
      code:
        "var c=null;for(var i=1;i<=app.project.numItems;i++){if(app.project.item(i).name==='T_text_A'){c=app.project.item(i);}}" +
        "if(!c){c=app.project.items.addComp('T_text_A',640,360,1,4,30);} while(c.numLayers){c.layer(1).remove();} c.name",
    },
    expect: (r) => r === C || `got ${r}`,
  },
  // fonts
  { tool: "list_fonts", args: { search: "arial", limit: 5 }, expect: (r) => (r.totalFonts > 0 && Array.isArray(r.fonts)) || JSON.stringify(r) },
  { tool: "list_fonts", name: "families only", args: { familiesOnly: true, limit: 3 }, expect: (r) => r.families?.length === 3 || JSON.stringify(r) },
  { tool: "find_font", args: { query: "Arial Bold" }, expect: (r) => (r.found === true && /Arial/i.test(r.best.family)) || JSON.stringify(r) },
  // creation
  {
    tool: "create_text_layer",
    args: {
      comp: C, text: "Hello MCP", name: "T_title",
      style: { font: "Arial Bold", fontSize: 64, fillColor: "#ff8800", strokeColor: "#000000", strokeWidth: 2, tracking: 20, justification: "center", allCaps: true },
    },
    expect: (r) => (r.name === "T_title" && r.textDocument.fontSize === 64 && r.anchorCentered === true) || JSON.stringify(r).slice(0, 400),
  },
  {
    tool: "create_paragraph_text",
    args: { comp: C, text: "A paragraph of text\nsecond line", boxSize: [300, 120], position: [320, 260], name: "T_para", style: { fontSize: 24 }, verticalAlignment: "center" },
    expect: (r) => (r.textDocument.boxTextSize?.[0] === 300) || JSON.stringify(r).slice(0, 400),
  },
  { tool: "create_text_layer", name: "unknown font fails", args: { comp: C, text: "x", style: { font: "NoSuchFontZZQ9" } }, expectError: true },
  // content & style
  { tool: "set_text_content", args: { comp: C, layer: "T_title", text: "Hello World" }, expect: (r) => r.textDocument.text === "Hello World" || r.textDocument.text },
  {
    tool: "set_text_style", name: "character range",
    args: { comp: C, layers: ["T_title"], style: { fillColor: "#00ff00", fontSize: 72 }, range: { start: 0, end: 5 } },
    expect: (r) => r.count === 1 || JSON.stringify(r),
  },
  { tool: "set_text_style", name: "multi layer", args: { comp: C, layers: ["T_title", "T_para"], style: { fauxItalic: true } }, expect: (r) => r.count === 2 || JSON.stringify(r) },
  {
    tool: "get_text_info", args: { comp: C, layer: "T_title", styleRuns: true },
    expect: (r) => (r.textDocument.fauxItalic === true && r.bounds?.width > 0 && Array.isArray(r.styleRuns) && r.styleRuns.length >= 2) || JSON.stringify(r).slice(0, 500),
  },
  // animators
  { tool: "create_text_layer", name: "animator fixture", args: { comp: C, text: "Animate me", name: "T_anim", position: [320, 100], style: { fontSize: 48 } }, expect: (r) => r.name === "T_anim" || r.name },
  {
    tool: "add_text_animator",
    args: {
      comp: C, layer: "T_anim", name: "Rise",
      properties: { position: [0, 50], opacity: 0, fillColor: "#ff0000", scale: 50, blur: 10, tracking: 5, rotation: 15 },
      selector: { basedOn: "words", shape: "ramp_up", easeHigh: 50, randomize: true, seed: 3 },
      animate: { property: "offset", from: -100, to: 100, startTime: 0, duration: 1.5, ease: "easy_ease" },
    },
    expect: (r) => (r.animator.properties.length === 7 && r.animator.selectors[0].settings.shape === "ramp_up" && r.animated.length === 1) || JSON.stringify(r).slice(0, 500),
  },
  {
    tool: "add_wiggly_selector", args: { comp: C, layer: "T_anim", animator: "Rise", maxAmount: 60, minAmount: -40, wigglesPerSecond: 3, correlation: 20 },
    expect: (r) => r.animator.selectors.some((s) => s.type === "wiggly") || JSON.stringify(r).slice(0, 400),
  },
  { tool: "animate_text_preset", name: "typewriter", args: { comp: C, layer: "T_anim", preset: "typewriter", duration: 1 }, expect: (r) => r.animators?.length === 1 || JSON.stringify(r) },
  { tool: "animate_text_preset", name: "wave", args: { comp: C, layer: "T_anim", preset: "wave", amount: 15 }, expect: (r) => !r.expressionError || r.expressionError },
  { tool: "animate_text_preset", name: "tracking_in", args: { comp: C, layer: "T_anim", preset: "tracking_in" }, expect: (r) => r.animators?.[0]?.properties.length === 2 || JSON.stringify(r) },
  { tool: "create_text_layer", name: "preset fixture", args: { comp: C, text: "Preset test words here", name: "T_pre", position: [320, 300], style: { fontSize: 30 } } },
  ...["fade_in_by_character", "fade_in_by_word", "slide_up_by_word", "scale_in_by_character", "blur_in", "random_fade"].map((p) => ({
    tool: "animate_text_preset", name: p, args: { comp: C, layer: "T_pre", preset: p, replaceExisting: true },
    expect: (r) => (r.preset === p && r.animators.length === 1) || JSON.stringify(r).slice(0, 300),
  })),
  { tool: "remove_text_animator", args: { comp: C, layer: "T_anim", animator: "MCP wave" }, expect: (r) => r.removed[0] === "MCP wave" || JSON.stringify(r) },
  {
    tool: "set_text_more_options", args: { comp: C, layer: "T_anim", anchorPointGrouping: "word", groupingAlignment: [0, -50], fillAndStroke: "all_strokes_over_all_fills" },
    expect: (r) => (r.anchorPointGrouping === "word" && r.fillAndStroke === "all_strokes_over_all_fills") || JSON.stringify(r),
  },
  { tool: "remove_text_animator", name: "remove all", args: { comp: C, layer: "T_anim", animator: "all" }, expect: (r) => r.remaining === 0 || JSON.stringify(r) },
  // source text keyframes & replace
  {
    tool: "set_source_text_keyframes",
    args: { comp: C, layer: "T_pre", keys: [{ time: 0, text: "One" }, { time: "30f", text: "Two", style: { fillColor: "#ff0000" } }, { time: 2, text: "Three" }] },
    expect: (r) => r.numKeys === 3 || JSON.stringify(r),
  },
  { tool: "set_text_content", name: "keyed content", args: { comp: C, layer: "T_pre", text: "Four", time: 3 }, expect: (r) => r.sourceTextKeys === 4 || JSON.stringify(r).slice(0, 300) },
  { tool: "set_text_style", name: "all keyframes", args: { comp: C, layers: ["T_pre"], style: { fontSize: 40 } }, expect: (r) => /all 4/.test(r.layers[0].applied) || JSON.stringify(r) },
  { tool: "replace_text", name: "dry run", args: { comp: C, find: "t", replace: "T", caseSensitive: false, dryRun: true }, expect: (r) => (r.dryRun === true && r.replacements > 0) || JSON.stringify(r) },
  { tool: "replace_text", name: "regex", args: { comp: C, find: "(H)ello", replace: "$1ola", regex: true }, expect: (r) => r.changed?.[0]?.after === "Hola World" || JSON.stringify(r) },
  // path text
  { tool: "create_text_layer", name: "path fixture", args: { comp: C, text: "AROUND THE CIRCLE", name: "T_path", style: { fontSize: 24 } } },
  { tool: "set_text_path", name: "circle", args: { comp: C, layer: "T_path", shape: "circle", radius: 100, firstMargin: 10 }, expect: (r) => (r.path === 1 && !!r.createdMask) || JSON.stringify(r) },
  { tool: "set_text_path", name: "arc", args: { comp: C, layer: "T_path", shape: "arc", radius: 200, startAngle: -45, endAngle: 45 }, expect: (r) => r.path === 2 || JSON.stringify(r) },
  { tool: "set_text_path", name: "existing mask", args: { comp: C, layer: "T_path", mask: 1, reverse: true }, expect: (r) => (r.path === 1 && r.pathOptions.reversePath === true) || JSON.stringify(r) },
  { tool: "get_text_info", name: "path info", args: { comp: C, layer: "T_path" }, expect: (r) => r.pathOptions.path === 1 || JSON.stringify(r.pathOptions) },
  // box text
  { tool: "set_text_box", name: "resize box", args: { comp: C, layer: "T_para", boxSize: [400, 150], verticalAlignment: "top" }, expect: (r) => r.textDocument.boxTextSize?.[0] === 400 || JSON.stringify(r).slice(0, 400) },
  { tool: "create_text_layer", name: "convert fixture", args: { comp: C, text: "Point to box", name: "T_conv", position: [200, 300], style: { fontSize: 30, fillColor: "#3366ff" } } },
  { tool: "add_text_animator", name: "animator to carry over", args: { comp: C, layer: "T_conv", properties: { opacity: 50 } } },
  { tool: "set_text_box", name: "point -> box", args: { comp: C, layer: "T_conv", mode: "box", boxSize: [300, 100] }, expect: (r) => (r.converted === true && Array.isArray(r.textDocument.boxTextSize)) || JSON.stringify(r).slice(0, 400) },
  { tool: "get_text_info", name: "animator survived", args: { comp: C, layer: "T_conv" }, expect: (r) => (r.textDocument.boxText === true && r.animators.length === 1) || JSON.stringify(r).slice(0, 400) },
  { tool: "set_text_box", name: "box -> point", args: { comp: C, layer: "T_conv", mode: "point" }, expect: (r) => (r.converted === true && !r.textDocument.boxTextSize) || JSON.stringify(r).slice(0, 400) },
  { tool: "fit_text_to_width", args: { comp: C, layer: "T_conv", width: 500 }, expect: (r) => Math.abs(r.bounds.width - 500) < 5 || JSON.stringify(r.bounds) },
  // text -> shapes (opens the comp in the viewer and selects only this layer)
  { tool: "create_text_layer", name: "shapes fixture", args: { comp: C, text: "SHAPES", name: "T_shape_src", style: { fontSize: 80 } } },
  {
    tool: "text_to_shapes", args: { comp: C, layer: "T_shape_src", name: "T_shapes_out" },
    expect: (r) => (r.shapeLayers?.[0]?.type === "shape" && r.shapeLayers[0].name === "T_shapes_out") || JSON.stringify(r).slice(0, 300),
  },
  { tool: "get_text_info", name: "non-text layer fails", args: { comp: C, layer: "T_shapes_out" }, expectError: true },
  { tool: "find_font", name: "family+style args", args: { family: "Arial", style: "Italic" }, expect: (r) => has(r, "best") },
];
