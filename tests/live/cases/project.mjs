// Live cases for the project module. Fixtures: comp T_project_Comp + PNGs rendered from it into build-dev/project-files/.
// Project-replacing / destructive cases (save/new/open/close/reduce/remove unused/consolidate) run LAST and only use files
// under build-dev/project-files/. The module ends by closing the test project, leaving AE with an empty untitled project.
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const D = path.join(root, "build-dev", "project-files").replace(/\\/g, "/");
const aep = `${D}/T_project_test.aep`;
const isArr = Array.isArray;

export default [
  // ---------- fixtures
  {
    tool: "run_script",
    name: "setup comp + PNGs",
    args: {
      wrapInFunction: true,
      args: { dir: D },
      code:
        "var fo=new Folder(args.dir); if(!fo.exists){fo.create();} var cc=new Folder(args.dir+'/collect'); " +
        "var c=app.project.items.addComp('T_project_Comp',64,48,1,1,24); c.layers.addSolid([1,0,0],'T_project_red',64,48,1);" +
        "for(var k=0;k<3;k++){c.saveFrameToPng(k/24,new File(args.dir+'/T_project_seq_'+('000'+k).slice(-4)+'.png'));}" +
        "c.saveFrameToPng(0,new File(args.dir+'/T_project_still.png')); c.saveFrameToPng(0,new File(args.dir+'/T_project_still2.png'));" +
        "c.saveFrameToPng(0,new File(args.dir+'/T_project_gone.png')); return 'ok';",
    },
    expect: (r) => r === "ok" || String(r),
  },
  // ---------- info / settings
  { tool: "get_project_info", expect: (r) => (typeof r.dirty === "boolean" && r.counts && r.counts.composition >= 1) || JSON.stringify(r) },
  { tool: "list_color_profiles", args: { filter: "srgb" }, expect: (r) => r.count >= 1 || JSON.stringify(r) },
  {
    tool: "set_project_settings",
    args: { bitsPerChannel: 16, timeDisplayType: "frames", expressionEngine: "javascript-1.0" },
    expect: (r) => (r.project.bitsPerChannel === 16 && r.project.timeDisplayType === "frames") || JSON.stringify(r.project),
  },
  {
    tool: "set_project_settings",
    name: "restore",
    args: { bitsPerChannel: 8, timeDisplayType: "timecode" },
    expect: (r) => r.project.bitsPerChannel === 8 || JSON.stringify(r.project),
  },
  { tool: "set_project_settings", name: "bad working space", args: { workingSpace: "No Such Profile" }, expectError: true },
  // ---------- folders + import
  { tool: "create_folder", args: { name: "T_project_Folder" }, expect: (r) => r.type === "folder" || JSON.stringify(r) },
  { tool: "create_folder", name: "nested", args: { name: "T_project_Sub", parent: "T_project_Folder" }, expect: (r) => r.path === "T_project_Folder/T_project_Sub" || r.path },
  { tool: "create_folder", name: "reuse", args: { name: "T_project_Sub", parent: "T_project_Folder", reuseExisting: true }, expect: (r) => r.existed === true || JSON.stringify(r) },
  {
    tool: "import_file",
    args: { path: `${D}/T_project_still.png`, folder: "T_project_Folder", name: "T_project_StillA" },
    expect: (r) => (r.item.kind === "still" && r.item.path === "T_project_Folder/T_project_StillA") || JSON.stringify(r.item),
    save: "still",
  },
  {
    tool: "import_file",
    name: "sequence",
    args: { path: `${D}/T_project_seq_0000.png`, sequence: true, folder: "T_project_Sub", name: "T_project_Seq" },
    expect: (r) => (r.item.kind === "video" && r.item.duration > 0) || JSON.stringify(r.item),
    save: "seq",
  },
  { tool: "import_file", name: "missing file", args: { path: `${D}/does-not-exist.png` }, expectError: true },
  { tool: "import_file", name: "bad importAs", args: { path: `${D}/T_project_still.png`, importAs: "comp" }, expectError: true },
  {
    tool: "import_files",
    args: { paths: [`${D}/T_project_still2.png`, `${D}/T_project_gone.png`, `${D}/nope.png`], folder: "T_project_Folder" },
    expect: (r) => (r.imported === 2 && r.failed === 1) || JSON.stringify(r),
    save: "multi",
  },
  {
    tool: "import_placeholder",
    args: { name: "T_project_PH", width: 100, height: 50, frameRate: 25, duration: 2, folder: "T_project_Folder" },
    expect: (r) => (r.kind === "placeholder" && r.width === 100) || JSON.stringify(r),
  },
  {
    tool: "run_script",
    name: "setup comp using footage",
    args: { code: "var u=app.project.items.addComp('T_project_Use',64,48,1,1,24); u.layers.add(AEMCP.getItem('T_project_Seq')); u.layers.add(AEMCP.getItem('T_project_StillA')); 'ok'" },
    expect: (r) => r === "ok" || String(r),
  },
  // ---------- query
  { tool: "list_items", args: { folder: "T_project_Folder" }, expect: (r) => r.total >= 5 || JSON.stringify(r) },
  { tool: "list_items", name: "type+regex+limit", args: { type: ["still", "placeholder"], nameRegex: "^t_project_", limit: 2 }, expect: (r) => (r.returned === 2 && r.truncated) || JSON.stringify(r) },
  { tool: "list_items", name: "bad type", args: { type: "bogus" }, expectError: true },
  {
    tool: "get_item_info",
    args: (v) => ({ item: v.seq.item.id }),
    expect: (r) => (r.interpretation && r.source.type === "file" && isArr(r.usedIn)) || JSON.stringify(r),
  },
  { tool: "get_item_info", name: "folder", args: { item: "T_project_Folder" }, expect: (r) => isArr(r.children) || JSON.stringify(r) },
  { tool: "get_item_info", name: "comp", args: { item: "T_project_Use" }, expect: (r) => (r.comp && r.comp.numLayers === 2) || JSON.stringify(r) },
  // ---------- organize
  { tool: "rename_item", args: { item: "T_project_still2.png", name: "T_project_StillB" }, expect: (r) => (r.name === "T_project_StillB" && r.previousName === "T_project_still2.png") || JSON.stringify(r) },
  { tool: "move_items", args: { items: ["T_project_StillB"], folder: "T_project_Sub" }, expect: (r) => r.items[0].path === "T_project_Folder/T_project_Sub/T_project_StillB" || JSON.stringify(r) },
  { tool: "move_items", name: "folder into own child", args: { items: ["T_project_Folder"], folder: "T_project_Sub" }, expectError: true },
  { tool: "set_item_label", args: { items: ["T_project_StillA", "T_project_StillB"], label: 9, comment: "mcp test" }, expect: (r) => (r.items.length === 2 && r.items[0].label === 9) || JSON.stringify(r) },
  { tool: "select_items", args: { items: ["T_project_StillA"] }, expect: (r) => (r.selected.length === 1 && r.selected[0].name === "T_project_StillA") || JSON.stringify(r) },
  { tool: "select_items", name: "clear", args: { items: "none" }, expect: (r) => r.selected.length === 0 || JSON.stringify(r) },
  // ---------- footage
  {
    tool: "set_footage_interpretation",
    args: { items: "T_project_Seq", alphaMode: "straight", conformFrameRate: 12, loop: 2, pixelAspect: 2 },
    expect: (r) => {
      const i = r.items[0].interpretation;
      return (i.alphaMode === "straight" && i.conformFrameRate === 12 && i.loop === 2 && i.pixelAspect === 2) || JSON.stringify(i);
    },
  },
  {
    tool: "set_footage_interpretation",
    name: "fields + pulldown",
    args: { items: "T_project_Seq", fieldSeparation: "upper", removePulldown: "WSSWW", highQualityFieldSeparation: true },
    expect: (r) => (r.items[0].interpretation.removePulldown === "WSSWW") || JSON.stringify(r.items[0].interpretation),
  },
  {
    tool: "set_footage_interpretation",
    name: "fields off clears pulldown",
    args: { items: "T_project_Seq", fieldSeparation: "off" },
    expect: (r) => (r.items[0].interpretation.fieldSeparation === "off" && r.items[0].interpretation.removePulldown === "OFF") || JSON.stringify(r.items[0].interpretation),
  },
  { tool: "set_footage_interpretation", name: "pulldown guard", args: { items: "T_project_Seq", removePulldown: "WSSWW" }, expectError: true },
  { tool: "set_footage_interpretation", name: "still conform guard", args: { items: "T_project_StillA", conformFrameRate: 24 }, expectError: true },
  { tool: "set_proxy", args: { item: "T_project_Comp", path: `${D}/T_project_still.png` }, expect: (r) => (r.useProxy === true && r.proxySource.type === "file") || JSON.stringify(r) },
  { tool: "set_proxy", name: "toggle off", args: { item: "T_project_Comp", useProxy: false }, expect: (r) => r.useProxy === false || JSON.stringify(r) },
  { tool: "set_proxy", name: "clear", args: { item: "T_project_Comp", clear: true }, expect: (r) => r.proxySource === null || JSON.stringify(r) },
  { tool: "replace_footage", args: { item: "T_project_StillA", path: `${D}/T_project_still2.png` }, expect: (r) => /T_project_still2\.png$/.test(r.source.file) || JSON.stringify(r) },
  { tool: "replace_footage", name: "placeholder -> solid", args: { item: "T_project_PH", mode: "solid", color: "#00ff00", name: "T_project_PHsolid" }, expect: (r) => (r.kind === "solid" && r.color === "#00ff00") || JSON.stringify(r) },
  {
    tool: "run_script",
    name: "remove a source file",
    args: { code: `var f=new File('${D}/T_project_gone.png'); f.remove(); 'removed'` },
    expect: (r) => r === "removed" || String(r),
  },
  { tool: "reload_footage", args: { all: true }, expect: (r) => r.reloaded >= 3 || JSON.stringify(r) },
  { tool: "find_missing_footage", expect: (r) => r.items.some((i) => i.name === "T_project_gone.png") || JSON.stringify(r) },
  { tool: "list_items", name: "missingOnly", args: { missingOnly: true }, expect: (r) => r.total >= 1 || JSON.stringify(r) },
  {
    tool: "collect_files",
    name: "dry run",
    args: { targetFolder: `${D}/collect`, dryRun: true },
    expect: (r) => (r.dryRun && r.files >= 4 && r.missing.length >= 1) || JSON.stringify(r),
  },
  {
    tool: "collect_files",
    name: "unsaved project",
    args: { targetFolder: `${D}/collect`, overwrite: true },
    expect: (r) => (r.copied >= 4 && r.projectCopy === null && r.warnings.length >= 1 && !!r.relinkScript) || JSON.stringify(r),
  },
  { tool: "delete_items", name: "non-empty folder guard", args: { items: ["T_project_Sub"] }, expectError: true },
  { tool: "delete_items", args: { items: ["T_project_gone.png"] }, expect: (r) => r.deleted.length === 1 || JSON.stringify(r) },

  // ---------- project lifecycle + destructive cleanup (LAST; files only under build-dev/project-files)
  { tool: "save_project", name: "untitled without path", expectError: true },
  { tool: "save_project", name: "save as", args: { path: aep, overwrite: true }, expect: (r) => (r.saved && r.project.dirty === false) || JSON.stringify(r) },
  { tool: "save_project", name: "save in place", expect: (r) => /T_project_test\.aep$/.test(r.saved) || JSON.stringify(r) },
  { tool: "save_project", name: "as copy", args: { path: `${D}/T_project_copy.aep`, asCopy: true, overwrite: true }, expect: (r) => (/T_project_copy\.aep$/.test(r.copiedTo) && /T_project_test\.aep$/.test(r.project.file)) || JSON.stringify(r) },
  {
    tool: "collect_files",
    name: "with project + comps",
    args: { targetFolder: `${D}/collect2`, comps: ["T_project_Use"], overwrite: true },
    expect: (r) => (r.projectCopy && r.footageItems === 2 && r.copied === 4) || JSON.stringify(r),
  },
  { tool: "create_folder", name: "make dirty", args: { name: "T_project_Dirty" } },
  { tool: "new_project", name: "dirty guard", expectError: true },
  { tool: "close_project", name: "dirty guard", expectError: true },
  { tool: "save_project", name: "incremental", args: { incremental: true }, expect: (r) => /T_project_test_\d{3}\.aep$/.test(r.saved) || JSON.stringify(r) },
  { tool: "new_project", args: { discardChanges: true }, expect: (r) => (r.project.file === null && r.project.numItems === 0) || JSON.stringify(r) },
  { tool: "open_project", args: { path: aep }, expect: (r) => (/T_project_test\.aep$/.test(r.project.file) && r.project.counts.composition >= 1) || JSON.stringify(r) },
  { tool: "open_project", name: "missing file", args: { path: `${D}/nope.aep`, discardChanges: true }, expectError: true },
  { tool: "consolidate_footage", expect: (r) => typeof r.removed === "number" || JSON.stringify(r) },
  { tool: "remove_unused_footage", expect: (r) => r.removed >= 1 || JSON.stringify(r) },
  { tool: "reduce_project", args: { keep: ["T_project_Use"] }, expect: (r) => (typeof r.removed === "number" && r.numItems >= 2) || JSON.stringify(r) },
  { tool: "close_project", args: { discardChanges: true }, expect: (r) => (r.closed && r.project && r.project.file === null) || JSON.stringify(r) },
  { tool: "new_project", name: "clean slate for next modules", expect: (r) => r.project.numItems === 0 || JSON.stringify(r) },
];
