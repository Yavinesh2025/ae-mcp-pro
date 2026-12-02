// Live cases for the comp module. Fixtures are named T_comp_*; every call passes `comp` explicitly.
const near = (a, b, eps = 0.01) => Math.abs(a - b) < eps;

// run_script snippets return strings (plain values) so the checks stay simple.
const SETUP_A =
  "var A=AEMCP.getComp('T_comp_A'), B=AEMCP.getComp('T_comp_B');" +
  "B.layers.addSolid([1,0,0],'T_comp_redsolid',100,100,1,2);" +
  "var s=A.layers.addSolid([0,1,0],'T_comp_green',200,200,1,5); s.position.setValueAtTime(0,[300,200]); s.position.setValueAtTime(1,[600,400]);" +
  "var pl=A.layers.add(B); pl.startTime=1; A.layers.addNull(); var t=A.layers.addText('hello'); t.inPoint=2; t.outPoint=3;" +
  "A.layers.addCamera('T_comp_cam',[640,360]); s.locked=true; 'ok '+A.numLayers";

const SETUP_R =
  "var c=app.project.items.addComp('T_comp_R',1000,500,1,4,25);" +
  "var a=c.layers.addSolid([1,0,0],'T_comp_sA',100,100,1); a.position.setValueAtTime(0,[100,100]); a.position.setValueAtTime(1,[900,400]); a.locked=true;" +
  "var b=c.layers.addSolid([0,1,0],'T_comp_sB',100,100,1); b.threeDLayer=true; b.position.setValue([500,250,200]);" +
  "var k=c.layers.addSolid([0,0,1],'T_comp_sK',50,50,1); k.parent=b;" +
  "var s=c.layers.addSolid([1,1,0],'T_comp_sS',50,50,1); s.position.dimensionsSeparated=true;" +
  "s.property('ADBE Transform Group').property('ADBE Position_0').setValue(200); s.property('ADBE Transform Group').property('ADBE Position_1').setValue(300);" +
  "c.layers.addCamera('T_comp_cam2',[500,250]); 'ok'";

// key 2 of the locked keyframed solid + separated X/Y of T_comp_sS + camera zoom
const READ_R =
  "var c=AEMCP.getComp('T_comp_R'); var t=c.layer('T_comp_sA').property('ADBE Transform Group');" +
  "var ts=c.layer('T_comp_sS').property('ADBE Transform Group');" +
  "var z=c.layer('T_comp_cam2').property('ADBE Camera Options Group').property('ADBE Camera Zoom').value;" +
  "[c.width,c.height,t.property('ADBE Position').keyValue(2)[0],t.property('ADBE Position').keyValue(2)[1]," +
  "ts.property('ADBE Position_0').value,ts.property('ADBE Position_1').value,Math.round(z),c.layer('T_comp_sA').locked?1:0].join(',')";

const SETUP_D =
  "var n=app.project.items.addComp('T_comp_Dn',300,300,1,2,25); n.layers.addSolid([1,0,1],'T_comp_dsn',50,50,1);" +
  "var c=app.project.items.addComp('T_comp_D',300,300,1,2,25); var s=c.layers.addSolid([1,0,0],'T_comp_ds',50,50,1); s.locked=true;" +
  "c.layers.add(n); var t=c.layers.addText('short'); t.outPoint=1; 'ok '+c.numLayers";

export default [
  // --- create / list / info
  {
    tool: "create_comp",
    args: { name: "T_comp_A", preset: "720p", duration: 5, frameRate: 25, bgColor: "#203040", folder: "T_comp_folder/sub" },
    expect: (r) => (r.width === 1280 && r.height === 720 && r.frameRate === 25 && r.bgColor === "#203040" && r.path === "T_comp_folder/sub/T_comp_A") || JSON.stringify(r),
  },
  {
    tool: "create_comp",
    name: "frames duration",
    args: { name: "T_comp_B", width: 400, height: 300, duration: "50f", frameRate: 25 },
    expect: (r) => (r.width === 400 && near(r.duration, 2)) || JSON.stringify(r),
  },
  { tool: "create_comp", name: "bad preset", args: { name: "T_comp_bad", preset: "nope" }, expectError: true },
  { tool: "run_script", name: "comp fixtures", args: { code: SETUP_A }, expect: (r) => r === "ok 5" || `got ${r}` },
  { tool: "list_comps", args: { name: "t_comp_" }, expect: (r) => r.total === 2 || JSON.stringify(r) },
  { tool: "list_comps", name: "folder filter", args: { folder: "T_comp_folder" }, expect: (r) => (r.total === 1 && r.comps[0].name === "T_comp_A") || JSON.stringify(r) },
  {
    tool: "get_comp_info",
    args: { comp: "T_comp_A" },
    expect: (r) => (r.layers.length === 5 && Array.isArray(r.renderers) && r.renderers.length > 0 && r.numLayers === 5) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "get_comp_layers_at_time",
    args: { comp: "T_comp_A", time: 2.5 },
    expect: (r) => (r.count === 5 && r.layers.filter((l) => l.rendered).length === 3) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "get_comp_layers_at_time",
    name: "onlyVisible at 10f",
    args: { comp: "T_comp_A", time: "10f", onlyVisible: true },
    expect: (r) => (r.count === 1 && r.layers[0].name === "T_comp_green") || JSON.stringify(r).slice(0, 300),
  },

  // --- settings
  {
    tool: "set_comp_settings",
    args: {
      comp: "T_comp_B", motionBlur: true, shutterAngle: 270, shutterPhase: -90, motionBlurSamplesPerFrame: 8,
      motionBlurAdaptiveSampleLimit: 64, frameBlending: true, renderer: "advanced3d", resolutionFactor: "half",
      preserveNestedFrameRate: true, preserveNestedResolution: true, hideShyLayers: true, bgColor: [255, 0, 0],
    },
    expect: (r) =>
      (r.changed.length === 12 && r.comp.shutterAngle === 270 && r.comp.motionBlur === true && r.comp.resolutionFactor[0] === 2 &&
        r.comp.bgColor === "#ff0000") || JSON.stringify(r).slice(0, 300),
  },
  { tool: "set_comp_settings", name: "bad renderer", args: { comp: "T_comp_B", renderer: "bogus" }, expectError: true },
  {
    tool: "set_comp_settings",
    name: "renderer back to classic",
    args: { comp: "T_comp_B", renderer: "classic3d" },
    expect: (r) => r.comp.renderer === "ADBE Advanced 3d" || JSON.stringify(r).slice(0, 300),
  },

  // --- duplicate / usage / time
  { tool: "duplicate_comp", args: { comp: "T_comp_A", newName: "T_comp_A_shallow" }, expect: (r) => r.comp.name === "T_comp_A_shallow" || JSON.stringify(r).slice(0, 300) },
  {
    tool: "duplicate_comp",
    name: "deep",
    args: { comp: "T_comp_A", newName: "T_comp_A_deep", deep: true, nestedSuffix: " deep" },
    expect: (r) => (r.duplicated.length === 2 && r.duplicated[1].name === "T_comp_B deep") || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "find_comp_usage",
    args: { item: "T_comp_B" },
    expect: (r) => (r.usedInCount === 2 && r.usedIn.every((u) => u.layers.length === 1)) || JSON.stringify(r),
  },
  { tool: "find_comp_usage", name: "transitive", args: { item: "T_comp_B deep", transitive: true }, expect: (r) => (r.usedInCount === 1 && r.allAncestorComps.length === 1) || JSON.stringify(r) },
  { tool: "set_current_time", args: { comp: "T_comp_A", time: "30f" }, expect: (r) => near(r.time, 1.2) || JSON.stringify(r) },
  { tool: "set_current_time", name: "out of range", args: { comp: "T_comp_A", time: 99 }, expectError: true },
  { tool: "open_comp", args: { comp: "T_comp_B", time: 0.5 }, expect: (r) => (r.opened && r.active) || JSON.stringify(r).slice(0, 300) },

  // --- work area / trim
  {
    tool: "set_work_area",
    args: { comp: "T_comp_A_shallow", start: 1, end: "00:00:04:00" },
    expect: (r) => (near(r.workAreaStart, 1) && near(r.workAreaEnd, 4)) || JSON.stringify(r),
  },
  { tool: "set_work_area", name: "end before start", args: { comp: "T_comp_A_shallow", start: 1, end: 0.5 }, expectError: true },
  { tool: "run_script", name: "comp marker", args: { code: "AEMCP.getComp('T_comp_A_shallow').markerProperty.setValueAtTime(2, new MarkerValue('m')); 'mk'" } },
  {
    tool: "trim_comp_to_work_area",
    args: { comp: "T_comp_A_shallow" },
    expect: (r) => (near(r.newDuration, 3) && near(r.trimmedFrom, 1) && r.markersShifted === 1) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "run_script",
    name: "trim shifted layers",
    args: { code: "var c=AEMCP.getComp('T_comp_A_shallow'); [c.layer('T_comp_B').startTime, c.markerProperty.keyTime(1)].join(',')" },
    expect: (r) => r === "0,1" || `got ${r}`,
  },

  // --- precompose / flowchart / from footage
  {
    tool: "precompose",
    args: { comp: "T_comp_A_shallow", layers: [2, 3], name: "T_comp_pre1" },
    expect: (r) => (r.newComp.numLayers === 2 && r.precompLayer.index === 2 && r.comp.numLayers === 4) || JSON.stringify(r).slice(0, 300),
  },
  { tool: "precompose", name: "leave attributes needs 1 layer", args: { comp: "T_comp_A_shallow", layers: [1, 2], moveAllAttributes: false }, expectError: true },
  {
    tool: "get_comp_flowchart",
    args: { comp: "T_comp_A_shallow", includeFootage: true },
    expect: (r) => (r.tree.precomps.length === 2 && r.tree.precomps.some((p) => p.name === "T_comp_pre1")) || JSON.stringify(r).slice(0, 300),
  },
  { tool: "get_comp_flowchart", name: "project roots", args: { project: true, depth: 1 }, expect: (r) => (r.rootCount >= 3 && Array.isArray(r.roots)) || JSON.stringify(r).slice(0, 300) },
  {
    tool: "create_comp_from_footage",
    args: { items: ["T_comp_green", "T_comp_redsolid", "T_comp_B"], mode: "single", name: "T_comp_fromA", sequence: true, overlap: "5f", stillDuration: 1 },
    expect: (r) => (near(r.comp.duration, 3.6) && r.comp.numLayers === 3 && r.comp.width === 200) || JSON.stringify(r).slice(0, 300),
  },
  {
    tool: "create_comp_from_footage",
    name: "each",
    args: { items: ["T_comp_green", "T_comp_B"], mode: "each", namePrefix: "T_comp_each_", folder: "T_comp_folder" },
    expect: (r) => (r.count === 2 && r.comps[1].name === "T_comp_each_T_comp_B" && r.comps[1].width === 400) || JSON.stringify(r).slice(0, 300),
  },

  // --- resize / crop
  { tool: "run_script", name: "resize fixture", args: { code: SETUP_R }, expect: (r) => r === "ok" || `got ${r}` },
  { tool: "resize_comp", args: { comp: "T_comp_R", scale: 0.5 }, expect: (r) => (r.to[0] === 500 && r.to[1] === 250 && r.camerasScaled === 1) || JSON.stringify(r) },
  { tool: "run_script", name: "resize result", args: { code: READ_R }, expect: (r) => r === "500,250,450,200,100,150,694,1" || `got ${r}` },
  {
    tool: "crop_comp_to_region",
    args: { comp: "T_comp_R", left: 100, top: 50, width: 300, height: 150 },
    expect: (r) => (r.comp.width === 300 && r.comp.height === 150 && r.layersShifted === 4) || JSON.stringify(r),
  },
  { tool: "run_script", name: "crop result", args: { code: READ_R }, expect: (r) => r === "300,150,350,150,0,100,694,1" || `got ${r}` },
  { tool: "resize_comp", name: "width keeps aspect", args: { comp: "T_comp_R", width: 600 }, expect: (r) => (r.to[0] === 600 && r.to[1] === 300) || JSON.stringify(r) },

  // --- duration
  { tool: "run_script", name: "duration fixture", args: { code: SETUP_D }, expect: (r) => r === "ok 3" || `got ${r}` },
  {
    tool: "set_comp_duration",
    args: { comp: "T_comp_D", duration: 4, recursive: true },
    expect: (r) => (near(r.comp.duration, 4) && r.compsChanged.length === 2 && r.layersExtended.length === 2 && r.notExtended.length === 0) || JSON.stringify(r).slice(0, 400),
  },
  {
    tool: "run_script",
    name: "duration result",
    args: { code: "var c=AEMCP.getComp('T_comp_D'); [c.layer('T_comp_Dn').outPoint, c.layer('short').outPoint, AEMCP.getComp('T_comp_Dn').duration, c.workAreaDuration].join(',')" },
    expect: (r) => r === "4,1,4,4" || `got ${r}`,
  },
  { tool: "set_comp_duration", name: "shorten", args: { comp: "T_comp_D", duration: "25f" }, expect: (r) => near(r.comp.duration, 1) || JSON.stringify(r).slice(0, 300) },
];
