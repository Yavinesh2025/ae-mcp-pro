// render module live cases: previews (images), frame export, render queue, Media Encoder (validate only), aerender.
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUT = path.join(root, "build-dev", "render-files").replace(/\\/g, "/");
const stamp = Date.now();
const json = (t) => { try { return JSON.parse(t); } catch { return {}; } };

const setup =
  "var p=app.project;" +
  "for(var i=p.numItems;i>=1;i--){ if(p.item(i).name.indexOf('T_render_')===0){ p.item(i).remove(); } }" +
  "var a=p.items.addComp('T_render_A',320,180,1,1,30); a.bgColor=[0.1,0.1,0.1];" +
  "var s=a.layers.addSolid([1,0,0],'red',160,90,1,1);" +
  "s.property('Position').setValueAtTime(0,[80,45]); s.property('Position').setValueAtTime(1,[240,135]);" +
  "a.layers.addText('Hi');" +
  "var b=p.items.addComp('T_render_Big',1920,1080,1,1,30); b.bgColor=[0,0,0.5];" +
  "var g=b.layers.addSolid([0,1,0],'green',400,400,1,1);" +
  "g.property('Position').setValueAtTime(0,[200,540]); g.property('Position').setValueAtTime(1,[1720,540]);" +
  "return a.name + ',' + b.name;";

export default [
  { tool: "run_script", name: "render fixtures", args: { code: setup, wrapInFunction: true }, expect: (r) => r === "T_render_A,T_render_Big" || `got ${r}` },

  // previews
  { tool: "preview_frame", args: { comp: "T_render_A", time: 0.5 }, expect: (r) => (r.image && r.mimeType === "image/png" && json(r.text).width === 320) || JSON.stringify(r).slice(0, 200) },
  { tool: "preview_frame", name: "downscaled 1080p", args: { comp: "T_render_Big", time: "15f" },
    expect: (r) => (r.image && json(r.text).width === 1024 && json(r.text).height === 576) || JSON.stringify(r).slice(0, 200) },
  { tool: "preview_frame", name: "maxSize + transparent + saved path", args: { comp: "T_render_Big", time: 0, maxSize: 300, background: "transparent", path: `${OUT}/case_preview_${stamp}.png` },
    expect: (r) => (r.image && json(r.text).width === 300) || JSON.stringify(r).slice(0, 200) },
  { tool: "preview_frame", name: "time outside comp", args: { comp: "T_render_A", time: 99 }, expectError: true },
  { tool: "preview_frames", args: { comp: "T_render_Big", count: 3, maxSize: 256 }, expect: (r) => (r.image && json(r.text).frames?.length === 3) || JSON.stringify(r).slice(0, 200) },
  { tool: "preview_frames", name: "contact sheet", args: { comp: "T_render_Big", times: [0, "10f", "20f", "29f"], contactSheet: true },
    expect: (r) => (r.image && json(r.text).columns === 2 && json(r.text).width <= 1024) || JSON.stringify(r).slice(0, 200) },
  { tool: "run_script", name: "no temp comps left", args: { code: "var n=0; for(var i=1;i<=app.project.numItems;i++){ if(app.project.item(i).name.indexOf('AEMCP_')===0){n++;} } n" },
    expect: (r) => r === 0 || `${r} temp comps left` },
  { tool: "export_frame", args: { comp: "T_render_A", time: "10f", path: `${OUT}/case_export_${stamp}.png` },
    expect: (r) => (r.size > 0 && r.pngSize?.width === 320 && r.pngSize?.height === 180) || JSON.stringify(r) },

  // render queue
  { tool: "list_render_templates", expect: (r) => (r.renderSettings?.length > 0 && r.outputModules?.some((o) => o.extension === "mp4")) || JSON.stringify(r).slice(0, 300) },
  { tool: "add_to_render_queue", args: { comp: "T_render_A", outputPath: `${OUT}/case_rq_${stamp}.mp4`, timeSpan: { start: 0, duration: "3f" } }, save: "rq",
    expect: (r) => (r.index >= 1 && r.status === "QUEUED" && r.frames === 3 && /H\.264/.test(r.outputModules[0].template)) || JSON.stringify(r) },
  { tool: "add_to_render_queue", name: "unknown template", args: { comp: "T_render_A", outputModuleTemplate: "No Such Template" }, expectError: true },
  { tool: "list_render_queue", args: { detail: true }, expect: (r, v) => (r.items?.some((i) => i.index === v.rq.index && i.renderSettings)) || JSON.stringify(r).slice(0, 300) },
  { tool: "update_render_item", args: (v) => ({ index: v.rq.index, comment: "T_render case", outputPath: `${OUT}/case_rq_${stamp}.mov` }),
    expect: (r) => (r.outputModules[0].template === "High Quality" && r.comment === "T_render case") || JSON.stringify(r) },
  { tool: "start_render", args: (v) => ({ only: [v.rq.index] }),
    expect: (r) => (r.failed === 0 && r.items[0].status === "DONE" && r.items[0].outputModules[0].exists) || JSON.stringify(r).slice(0, 400) },
  { tool: "queue_in_media_encoder", name: "validate only", args: { comp: "T_render_A", outputPath: `${OUT}/case_ame_${stamp}.mp4`, validateOnly: true },
    expect: (r) => (r.validateOnly === true && !!r.wouldQueue) || JSON.stringify(r) },
  { tool: "remove_render_item", args: (v) => ({ index: v.rq.index }), expect: (r) => r.removed?.comp?.name === "T_render_A" || JSON.stringify(r) },
  { tool: "add_to_render_queue", name: "item to clear", args: { comp: "T_render_A" },
    // without outputPath AE either asks for an output or reuses its remembered output folder - both are valid
    expect: (r) => ["NEEDS_OUTPUT", "QUEUED"].indexOf(r.status) >= 0 || JSON.stringify(r) },
  { tool: "clear_render_queue", expect: (r) => (r.removed >= 1 && r.remaining === 0) || JSON.stringify(r) },

  // background render (saves the project to build-dev/render-files first)
  { tool: "render_with_aerender", args: { comp: "T_render_A", outputPath: `${OUT}/case_aer_${stamp}.mp4`, startFrame: 0, endFrame: 2, saveFirst: `${OUT}/T_render_project.aep` },
    save: "job", expect: (r) => (typeof r.jobId === "string" && r.frames.total === 3) || JSON.stringify(r) },
  { tool: "get_aerender_status", args: (v) => ({ jobId: v.job.jobId }), expect: (r) => (["running", "done", "ended"].includes(r.state)) || JSON.stringify(r).slice(0, 400) },
  { tool: "get_aerender_status", name: "list jobs", expect: (r) => Array.isArray(r.jobs) || JSON.stringify(r) },
  { tool: "cancel_aerender", args: { jobId: "job-does-not-exist" }, expectError: true },
];
