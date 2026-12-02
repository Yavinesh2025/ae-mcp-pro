// workflow module live cases. Fixtures are prefixed T_workflow_. Runs last, in a fresh unsaved project.
const C = "T_workflow_A";

const setup = `
var p = app.project;
var c = p.items.addComp('${C}', 320, 180, 1, 4, 25);
var s = c.layers.addSolid([1, 0, 0], 'T_workflow_Red', 320, 180, 1, 4);
s.property('ADBE Effect Parade').addProperty('ADBE Gaussian Blur 2');
s.property('ADBE Transform Group').property('ADBE Rotate Z').expression = 'bogus_var * 2';
var t = c.layers.addText('Hello'); t.name = 'T_workflow_Title'; t.threeDLayer = true;
var n = c.layers.addNull(4); n.name = 'T_workflow_Null';
var late = c.layers.addSolid([0, 1, 0], 'T_workflow_Late', 50, 50, 1, 2); late.startTime = 10;
p.items.addComp('T_workflow_Empty', 100, 100, 1, 2, 25);
p.items.addFolder('T_workflow_EmptyFolder');
var org = p.items.addFolder('T_workflow_Org');
var c3 = p.items.addComp('T_workflow_OrgComp', 100, 100, 1, 2, 25); c3.parentFolder = org;
var s2 = c3.layers.addSolid([0, 0, 1], 'T_workflow_OrgSolid', 100, 100, 1, 2); s2.source.parentFolder = org;
return 'ok';`;

export default [
  { tool: "run_script", name: "workflow setup", args: { code: setup, wrapInFunction: true }, expect: (r) => r === "ok" || `got ${JSON.stringify(r)}` },

  // menu commands (read-only lookup + safety refusals)
  {
    tool: "find_menu_command",
    args: { names: ["Deselect All", "Nonexistent Command XYZ"] },
    expect: (r) => (r.commands[0].id > 0 && r.commands[1].found === false) || JSON.stringify(r),
  },
  { tool: "execute_menu_command", name: "refuses dialog command", args: { name: "Open Project..." }, expectError: true },
  { tool: "execute_menu_command", name: "refuses quit", args: { name: "Exit" }, expectError: true },
  { tool: "execute_menu_command", name: "refuses denied id", args: { id: 3 }, expectError: true },
  { tool: "run_script", name: "open comp in viewer", args: { code: `AEMCP.getComp('${C}').openInViewer(); 'ok'` } },
  { tool: "execute_menu_command", args: { name: "Deselect All" }, expect: (r) => r.executed === true || JSON.stringify(r) },

  // selection
  {
    tool: "get_selection",
    args: { comp: C },
    expect: (r) => (r.comp?.name === C && Array.isArray(r.selectedLayers) && Array.isArray(r.selectedItems)) || JSON.stringify(r),
  },

  // audits / search
  {
    tool: "search_layers",
    args: { name: "T_workflow_", type: ["solid", "text"] },
    expect: (r) => r.count >= 3 || JSON.stringify(r),
  },
  { tool: "search_layers", name: "by effect", args: { comp: C, effect: "ADBE Gaussian Blur 2" }, expect: (r) => (r.count === 1 && r.matches[0].layer.name === "T_workflow_Red") || JSON.stringify(r) },
  { tool: "search_layers", name: "3D regex", args: { comp: C, name: "/title$/i", threeD: true }, expect: (r) => r.count === 1 || JSON.stringify(r) },
  { tool: "search_layers", name: "has expression", args: { comp: C, hasExpression: true }, expect: (r) => r.count === 1 || JSON.stringify(r) },
  {
    tool: "find_expression_errors",
    args: { comp: C },
    expect: (r) => (r.count === 1 && r.errors[0].path.indexOf("Rotation") >= 0) || JSON.stringify(r),
  },
  { tool: "project_health_report", name: "quick", args: { quick: true }, expect: (r) => (r.emptyComps.length >= 1 && r.emptyFolders.length >= 1) || JSON.stringify(r.counts) },
  {
    tool: "project_health_report",
    name: "full",
    args: { listLimit: 20 },
    expect: (r) =>
      (r.expressionErrors.length >= 1 && r.layersOutsideCompTime.some((x) => x.layer.name === "T_workflow_Late")) || JSON.stringify(r.counts),
  },

  // batch rename
  {
    tool: "batch_rename_layers",
    name: "dry run",
    args: { comp: C, layers: "all", pattern: "{comp}_{type}_{n:2}", dryRun: true },
    expect: (r) => (r.renamed === 0 && r.changes.length === 4 && /_0[1-4]$/.test(r.changes[0].to)) || JSON.stringify(r),
  },
  {
    tool: "batch_rename_layers",
    args: { comp: C, layers: "all", find: "T_workflow_", replace: "WF ", case: "upper" },
    expect: (r) => (r.renamed === 4 && r.changes.some((c) => c.to === "WF RED")) || JSON.stringify(r),
  },
  {
    tool: "batch_rename_layers",
    name: "regex back",
    args: { comp: C, layers: "all", find: "^WF (.+)$", regex: true, replace: "T_workflow_$1", case: "title" },
    expect: (r) => (r.renamed === 4 && r.changes.some((c) => c.to === "T_workflow_red")) || JSON.stringify(r),
  },
  { tool: "batch_rename_items", name: "needs scope", args: { prefix: "x" }, expectError: true },
  {
    tool: "batch_rename_items",
    args: { folder: "T_workflow_Org", type: "composition", pattern: "{name}_v{n}" },
    expect: (r) => (r.renamed === 1 && r.changes[0].to.indexOf("T_workflow_OrgComp_v1") === 0) || JSON.stringify(r),
  },

  // organize (scoped to the fixture folder so nothing else moves)
  {
    tool: "organize_project",
    name: "dry run",
    args: { dryRun: true },
    expect: (r) => (r.dryRun === true && r.moved === 0 && r.moves.length >= 1) || JSON.stringify(r),
  },
  {
    tool: "organize_project",
    args: { scopeFolder: "T_workflow_Org", parentFolder: "T_workflow_Org", folders: { comps: "T_workflow_Comps", solids: "Assets/T_workflow_Solids" } },
    expect: (r) => (r.moved === 2 && r.moves.some((m) => m.to === "T_workflow_Org/Assets/T_workflow_Solids")) || JSON.stringify(r),
  },

  // Essential Graphics
  {
    tool: "add_to_essential_graphics",
    args: { comp: C, layer: "T_workflow_title", property: "Source Text", name: "Headline", templateName: "T_workflow_Template" },
    expect: (r) => (r.templateName === "T_workflow_Template" && r.controllers.some((c) => c.name === "Headline")) || JSON.stringify(r),
  },
  {
    tool: "add_to_essential_graphics",
    name: "list form",
    args: { comp: C, properties: [{ layer: "T_workflow_red", property: "Effects/Gaussian Blur/Blurriness", name: "Blur" }] },
    expect: (r) => r.controllerCount === 2 || JSON.stringify(r),
  },
  { tool: "list_essential_graphics", args: { comp: C }, expect: (r) => (r.controllerCount === 2 && r.controllers.length === 2) || JSON.stringify(r) },
  // unsaved project -> must refuse instead of letting AE open a Save As dialog
  { tool: "export_mogrt", name: "refuses unsaved project", args: { comp: C, folder: "C:/Temp/aemcp-mogrt" }, expectError: true },

  // control layer
  {
    tool: "create_control_layer",
    args: {
      comp: C,
      controls: [
        { type: "slider", name: "Size", value: 50 },
        { type: "checkbox", name: "Show", value: true },
        { type: "color", name: "Tint", value: "#00ff00" },
        { type: "point", name: "Offset", value: [10, 20] },
        { type: "dropdown", name: "Mode", items: ["A", "B", "C"], value: 2 },
      ],
      links: [
        { control: "Size", layer: "T_workflow_red", property: "Scale" },
        { control: "Show", layer: "T_workflow_red", property: "Opacity", mode: "toggle" },
        { control: "Offset", layer: "T_workflow_title", property: "Position", mode: "add" },
        { control: "Size", layer: "T_workflow_title", property: "Opacity", expression: "clamp({ctrl}, 0, 100)" },
      ],
    },
    expect: (r) =>
      (r.layer.name === "Controls" && r.controls.length === 5 && r.links.length === 4 && r.links.every((l) => !l.error)) || JSON.stringify(r),
  },
  {
    tool: "create_control_layer",
    name: "reuse + update",
    args: { comp: C, controls: [{ type: "slider", name: "Size", value: 75 }] },
    expect: (r) => (r.reused === true && r.controls[0].existed === true && r.controls[0].value === 75) || JSON.stringify(r),
  },

  // undo / redo: the previous call set Size to 75 in one undo group
  { tool: "undo", args: { steps: 1 }, expect: (r) => r.steps === 1 || JSON.stringify(r) },
  {
    tool: "search_layers",
    name: "after undo (read-only check)",
    args: { comp: C, name: "Controls" },
    expect: (r) => r.count === 1 || JSON.stringify(r),
  },
  { tool: "redo", args: {}, expect: (r) => r.steps === 1 || JSON.stringify(r) },
  { tool: "undo", name: "undo control layer creation", args: { steps: 2 }, expect: (r) => r.steps === 2 || JSON.stringify(r) },
  {
    tool: "search_layers",
    name: "control layer gone after undo",
    args: { comp: C, name: "Controls" },
    expect: (r) => r.count === 0 || `control layer still there: ${JSON.stringify(r)}`,
  },
  { tool: "redo", name: "redo 2", args: { steps: 2 } },
  {
    tool: "search_layers",
    name: "control layer back after redo",
    args: { comp: C, name: "Controls" },
    expect: (r) => r.count === 1 || `control layer missing after redo: ${JSON.stringify(r)}`,
  },

  // caches (last: 'undo' wipes the undo history)
  { tool: "purge_caches", args: { target: "image" }, expect: (r) => (r.purged === "image" && r.undoHistoryCleared === false) || JSON.stringify(r) },
  { tool: "purge_caches", name: "undo history", args: { target: "undo" }, expect: (r) => r.undoHistoryCleared === true || JSON.stringify(r) },
];
