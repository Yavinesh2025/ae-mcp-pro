import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { ToolDef } from "../registry.js";
import { errorResult, jsonResult } from "../registry.js";
import { compRef, compRefRequired, time } from "./_shared.js";
import { findAEInstalls, tempDir } from "../config.js";
import { waitForFile } from "../util.js";

/* ------------------------------------------------------------------ helpers */

/** Width/height from a PNG header (IHDR), or null. */
function pngSize(file: string): { width: number; height: number } | null {
  try {
    const fd = fs.openSync(file, "r");
    const b = Buffer.alloc(24);
    fs.readSync(fd, b, 0, 24, 0);
    fs.closeSync(fd);
    if (b.readUInt32BE(0) !== 0x89504e47) return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } catch {
    return null;
  }
}

/** Wait for every PNG and build one MCP result with image blocks followed by a JSON text block. */
async function imagesResult(files: string[], extra: unknown): Promise<CallToolResult> {
  const content: CallToolResult["content"] = [];
  const missing: string[] = [];
  for (const f of files) {
    if (!(await waitForFile(f, 30_000))) {
      missing.push(f);
      continue;
    }
    content.push({ type: "image", data: fs.readFileSync(f).toString("base64"), mimeType: "image/png" });
  }
  if (!content.length) return errorResult(`After Effects did not write the preview PNG(s): ${missing.join(", ")}`);
  content.push({ type: "text", text: JSON.stringify(missing.length ? { ...(extra as object), missing } : extra, null, 2) });
  return { content };
}

const background = z
  .union([z.literal("comp"), z.literal("transparent"), z.string(), z.array(z.number()).min(3).max(4)])
  .optional();

const timeSpan = z
  .union([
    z.enum(["comp", "work_area"]),
    z.object({
      start: time.optional().describe("Start time (default: current span start)."),
      duration: time.optional().describe("Length of the span."),
      end: time.optional().describe("End time, exclusive (alternative to duration): start 0, end 1 = the first second."),
    }),
  ])
  .optional()
  .describe("What to render: 'work_area', 'comp' (whole comp) or {start, duration|end}. Default: AE's render-settings default (work area).");

const omTemplate = z
  .string()
  .optional()
  .describe("Output module template name (see list_render_templates), e.g. 'High Quality', 'H.264 - Match Render Settings - 15 Mbps'.");
const rsTemplate = z.string().optional().describe("Render settings template, e.g. 'Best Settings' or 'Draft Settings'.");

/* ------------------------------------------------------------------ aerender jobs */

interface AerenderJob {
  id: string;
  pid: number | null;
  exe: string;
  args: string[];
  log: string;
  output: string;
  project: string;
  comp: string;
  totalFrames: number | null;
  startedAt: string;
  exitCode?: number | null;
  endedAt?: string;
}

function jobsDir(): string {
  const d = path.join(tempDir(), "aerender");
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const jobFile = (id: string) => path.join(jobsDir(), `${id}.json`);
function saveJob(j: AerenderJob) {
  fs.writeFileSync(jobFile(j.id), JSON.stringify(j, null, 2));
}
function loadJob(id: string): AerenderJob | null {
  try {
    return JSON.parse(fs.readFileSync(jobFile(id), "utf8")) as AerenderJob;
  } catch {
    return null;
  }
}
function pidAlive(pid: number | null): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
function readLog(file: string): string {
  try {
    const b = fs.readFileSync(file);
    // aerender may write UTF-16LE on Windows: lots of NUL bytes
    let zeros = 0;
    for (let i = 1; i < Math.min(b.length, 400); i += 2) if (b[i] === 0) zeros++;
    return zeros > 50 ? b.toString("utf16le") : b.toString("utf8");
  } catch {
    return "";
  }
}
function parseProgress(log: string, totalFrames: number | null) {
  const lines = log.split(/\r?\n/);
  let lastFrame: number | null = null;
  let framesSeen = 0;
  let total = totalFrames;
  let duration: string | null = null;
  let fps: number | null = null;
  const errors: string[] = [];
  let finished = false;
  for (const l of lines) {
    const m = l.match(/PROGRESS:\s+[\d:;.]+\s+\((\d+)\)/);
    if (m) {
      lastFrame = Number(m[1]);
      framesSeen++;
    }
    const d = l.match(/PROGRESS:\s+Duration:\s*([\d:;.]+)/);
    if (d) duration = d[1];
    const f = l.match(/PROGRESS:\s+Frame Rate:\s*([\d.]+)/);
    if (f) fps = Number(f[1]);
    if (/Finished composition|Total Time Elapsed/i.test(l)) finished = true;
    if (/(^|\s)(ERROR|aerender Error|unable to|Error:)/i.test(l) && errors.length < 10) errors.push(l.trim());
  }
  if (total == null && duration && fps) {
    const parts = duration.split(/[:;]/).map(Number);
    if (parts.length === 4) total = Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * fps + parts[3]);
  }
  const percent = total && framesSeen ? Math.min(100, Math.round((framesSeen / total) * 1000) / 10) : finished ? 100 : 0;
  return { framesRendered: framesSeen, lastFrame, totalFrames: total, percent, finished, errors };
}

const EXT_OM: Record<string, string> = {
  mp4: "H.264 - Match Render Settings - 15 Mbps",
  mov: "High Quality",
  avi: "Lossless",
  tif: "TIFF Sequence with Alpha",
  tiff: "TIFF Sequence with Alpha",
  psd: "Photoshop",
  aif: "AIFF 48kHz",
  aiff: "AIFF 48kHz",
};
const SEQ_EXT = new Set(["tif", "tiff", "psd", "png", "jpg", "jpeg", "exr", "tga", "dpx"]);

function pickAerender(aeVersion: string | undefined): string | null {
  const installs = findAEInstalls().filter((i) => fs.existsSync(i.aerender));
  if (!installs.length) return null;
  const major = aeVersion ? Number(String(aeVersion).split(".")[0]) : NaN;
  const year = Number.isFinite(major) ? String(2000 + major) : "";
  return (installs.find((i) => i.version === year) ?? installs[0]).aerender;
}

/* ------------------------------------------------------------------ tools */

export const tools: ToolDef[] = [
  {
    name: "preview_frame",
    title: "Preview a frame (image)",
    description:
      "Render ONE frame of a composition and return it as an IMAGE so you can see the result of your changes. Use it after " +
      "every visual change. The frame is downscaled so its longest side is at most maxSize px (default 1024; 0 = full size) " +
      "and drawn over the comp's background color (default) instead of transparency. Also returns width/height/time as text. " +
      "Rendering uses a temporary comp that is removed again (one undo step).",
    input: {
      comp: compRef,
      time: time.optional().describe("Frame time (seconds, '12f' or timecode). Default: the comp's current time."),
      maxSize: z.number().int().min(0).optional().describe("Longest side in px (default 1024). 0 = full comp resolution."),
      background: background.describe("'comp' (comp background color, default), 'transparent', or a color '#RRGGBB'."),
      path: z.string().optional().describe("Optional absolute .png path to keep the frame (default: a temp previews folder)."),
    },
    readOnly: true,
    timeoutMs: 120_000,
    post: async (result) => {
      const r = result as { file: string };
      return imagesResult([r.file], r);
    },
  },
  {
    name: "preview_frames",
    title: "Preview several frames (images)",
    description:
      "See an animation at several moments: renders several frames of a comp and returns them as IMAGES (max 6 separate " +
      "images), or as ONE contact-sheet grid image (contactSheet=true, up to 16 frames, labeled with time and frame number). " +
      "Give explicit 'times', or 'count' evenly spaced frames over the work area (default) or whole comp.",
    input: {
      comp: compRef,
      times: z.array(time).max(16).optional().describe("Explicit frame times. Overrides count."),
      count: z.number().int().min(1).max(16).optional().describe("Number of evenly spaced frames (default 4)."),
      range: z.enum(["work_area", "comp"]).optional().describe("Span for evenly spaced frames (default work_area)."),
      contactSheet: z.boolean().optional().describe("Return one grid image instead of separate images (default false)."),
      columns: z.number().int().min(1).max(16).optional().describe("Contact sheet columns (default: square-ish grid)."),
      labels: z.boolean().optional().describe("Contact sheet: draw time/frame labels in each cell (default true)."),
      maxSize: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("Longest side in px: per image (default 512), or of the whole contact sheet (default 1024)."),
      background: background.describe("'comp' (default), 'transparent' or '#RRGGBB'."),
    },
    readOnly: true,
    timeoutMs: 300_000,
    post: async (result) => {
      const r = result as { file?: string; frames?: { file: string }[] };
      const files = r.file ? [r.file] : (r.frames ?? []).map((f) => f.file);
      return imagesResult(files, r);
    },
  },
  {
    name: "export_frame",
    title: "Export a frame as PNG",
    description:
      "Save one frame of a composition as a full-resolution PNG file at a given path (no image is returned, only path and size). " +
      "Transparent background by default (alpha kept); pass background='comp' or a color to flatten it.",
    input: {
      comp: compRef,
      path: z.string().describe("Absolute output path ending in .png (missing folders are created)."),
      time: time.optional().describe("Frame time. Default: the comp's current time."),
      background: background.describe("'transparent' (default), 'comp' or '#RRGGBB'."),
      overwrite: z.boolean().optional().describe("Replace an existing file (default true)."),
    },
    timeoutMs: 180_000,
    post: async (result) => {
      const r = result as { path: string; size?: number | null; exists?: boolean };
      const ok = await waitForFile(r.path, 60_000);
      if (!ok) return errorResult(`After Effects did not write ${r.path}`);
      const size = fs.statSync(r.path).size;
      return jsonResult({ ...r, exists: true, size, pngSize: pngSize(r.path) });
    },
  },
  {
    name: "add_to_render_queue",
    title: "Add comp to render queue",
    description:
      "Add a composition to the After Effects render queue. The outputPath extension picks a matching output-module template " +
      "when none is given (.mp4 -> H.264, .mov -> High Quality (QuickTime), .avi -> Lossless, .tif -> TIFF Sequence with Alpha, " +
      ".psd -> Photoshop sequence, .aif -> AIFF audio); image sequences get a _[#####] frame-number token. Returns the queue " +
      "item index (use it with update_render_item / start_render) and the resolved output path. Does not start rendering.",
    input: {
      comp: compRef,
      outputPath: z.string().optional().describe("Absolute output file path. Without it the item stays 'NEEDS_OUTPUT'."),
      outputModuleTemplate: omTemplate,
      renderSettingsTemplate: rsTemplate,
      timeSpan,
      skipFrames: z.number().int().min(0).optional().describe("Render every (n+1)th frame (0 = all)."),
      comment: z.string().optional().describe("Comment shown in the render queue."),
    },
  },
  {
    name: "list_render_queue",
    title: "List render queue",
    description:
      "List render queue items: index, comp, status (QUEUED, NEEDS_OUTPUT, UNQUEUED, RENDERING, DONE, ERR_STOPPED, " +
      "USER_STOPPED, WILL_CONTINUE), render flag, time span, output modules (template, format, path), start time and " +
      "elapsed seconds when rendered. detail=true adds the full render/output settings; checkFiles=true checks output files exist.",
    input: {
      detail: z.boolean().optional().describe("Include full render settings and output module settings."),
      checkFiles: z.boolean().optional().describe("Check whether output files exist (and count sequence frames)."),
    },
    readOnly: true,
  },
  {
    name: "list_render_templates",
    title: "List render templates",
    description:
      "List render settings templates and output module templates available in this After Effects, with each output " +
      "template's format, file extension, channels and whether it writes an image sequence. Uses a temporary render queue item.",
    input: {
      withFormats: z.boolean().optional().describe("Probe each output template's format/extension (default true)."),
      includeHidden: z.boolean().optional().describe("Include AE's internal _HIDDEN templates (default false)."),
    },
    readOnly: true,
  },
  {
    name: "update_render_item",
    title: "Update render queue item",
    description:
      "Change a render queue item by index: queue/unqueue it (render flag), templates, output path (extension can pick the " +
      "template like add_to_render_queue), time span, skip frames, comment.",
    input: {
      index: z.number().int().min(1).describe("1-based render queue item index (see list_render_queue)."),
      render: z.boolean().optional().describe("true = queued for rendering, false = unqueued."),
      outputPath: z.string().optional().describe("New absolute output path."),
      outputModule: z.number().int().min(1).optional().describe("Output module index on the item (default 1)."),
      outputModuleTemplate: omTemplate,
      renderSettingsTemplate: rsTemplate,
      timeSpan,
      skipFrames: z.number().int().min(0).optional().describe("Render every (n+1)th frame (0 = all)."),
      comment: z.string().optional().describe("Comment shown in the render queue."),
      detail: z.boolean().optional().describe("Return full settings after the change."),
    },
  },
  {
    name: "remove_render_item",
    title: "Remove render queue item",
    description: "Remove one item from the render queue by its 1-based index. Later items move up by one index.",
    input: { index: z.number().int().min(1).describe("1-based render queue item index.") },
    destructive: true,
  },
  {
    name: "clear_render_queue",
    title: "Clear render queue",
    description: "Remove all render queue items, or only finished ones (DONE / stopped) with onlyFinished=true.",
    input: { onlyFinished: z.boolean().optional().describe("Only remove items that finished or stopped (default false).") },
    destructive: true,
  },
  {
    name: "start_render",
    title: "Render the render queue",
    description:
      "Render queued render-queue items inside After Effects and wait until done. WARNING: After Effects is BUSY and " +
      "unresponsive for the whole render, so keep it short, or use render_with_aerender / queue_in_media_encoder for long renders " +
      "in the background. 'only' renders just those item indices (other queued items are unqueued during the render and " +
      "re-queued afterwards). Returns each item's final status and whether its output files exist.",
    input: {
      only: z.array(z.number().int().min(1)).optional().describe("Render only these 1-based item indices."),
    },
    timeoutMs: 3_600_000,
  },
  {
    name: "render_with_aerender",
    title: "Background render with aerender",
    description:
      "Render a comp in the background with aerender.exe (After Effects' command-line renderer), so After Effects stays usable. " +
      "aerender reads the SAVED project file: fails when the project is unsaved or has unsaved changes unless saveFirst is " +
      "given (true = save in place, or an absolute .aep path = save as). Returns a job id; poll get_aerender_status for progress. " +
      "The extension of outputPath picks the output template like add_to_render_queue.",
    command: "render_aerender_prepare",
    input: {
      comp: compRefRequired,
      outputPath: z.string().describe("Absolute output path, e.g. C:/renders/shot.mp4 (sequences get _[#####] added)."),
      outputModuleTemplate: omTemplate,
      renderSettingsTemplate: rsTemplate,
      startFrame: z.number().int().optional().describe("First frame to render (default: work area start)."),
      endFrame: z.number().int().optional().describe("Last frame to render (inclusive, default: work area end)."),
      saveFirst: z
        .union([z.boolean(), z.string()])
        .optional()
        .describe("true = save the project in place first; a string = save the project as this .aep path first."),
      extraArgs: z.array(z.string()).optional().describe("Extra aerender arguments, e.g. ['-mp'] or ['-continueOnMissingFootage']."),
    },
    local: async (args, { bridge }) => {
      const prep = await bridge.call("render_aerender_prepare", { comp: args.comp, saveFirst: args.saveFirst }, { timeoutMs: 300_000 });
      if (!prep.ok) return errorResult(`render_with_aerender failed: ${prep.error?.message}`);
      const p = prep.result as {
        projectPath: string;
        comp: string;
        frameRate: number;
        workAreaStartFrame: number;
        workAreaFrames: number;
        aeVersion: string;
        saved: string | null;
      };
      const exe = pickAerender(p.aeVersion);
      if (!exe) return errorResult("aerender was not found next to any installed After Effects (set AE_PATH to the Support Files folder).");
      let output = path.resolve(String(args.outputPath));
      const ext = path.extname(output).slice(1).toLowerCase();
      if (SEQ_EXT.has(ext) && !output.includes("[#")) output = output.replace(/(\.[^.\\/]+)$/, "_[#####]$1");
      fs.mkdirSync(path.dirname(output), { recursive: true });
      const om = args.outputModuleTemplate ? String(args.outputModuleTemplate) : EXT_OM[ext];
      const start = args.startFrame != null ? Number(args.startFrame) : p.workAreaStartFrame;
      const end = args.endFrame != null ? Number(args.endFrame) : p.workAreaStartFrame + p.workAreaFrames - 1;
      if (end < start) return errorResult(`endFrame (${end}) is before startFrame (${start}).`);
      const argv = ["-project", p.projectPath, "-comp", p.comp, "-output", output, "-s", String(start), "-e", String(end)];
      if (om) argv.push("-OMtemplate", om);
      if (args.renderSettingsTemplate) argv.push("-RStemplate", String(args.renderSettingsTemplate));
      if (Array.isArray(args.extraArgs)) argv.push(...args.extraArgs.map(String));
      const id = `job-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}-${Math.floor(Math.random() * 1e4)}`;
      const log = path.join(jobsDir(), `${id}.log`);
      const fd = fs.openSync(log, "a");
      const child = spawn(exe, argv, { detached: true, stdio: ["ignore", fd, fd], windowsHide: true });
      fs.closeSync(fd);
      const job: AerenderJob = {
        id,
        pid: child.pid ?? null,
        exe,
        args: argv,
        log,
        output,
        project: p.projectPath,
        comp: p.comp,
        totalFrames: end - start + 1,
        startedAt: new Date().toISOString(),
      };
      saveJob(job);
      child.on("error", (e) => {
        const j = loadJob(id) ?? job;
        j.exitCode = -1;
        j.endedAt = new Date().toISOString();
        saveJob(j);
        try {
          fs.appendFileSync(log, `\nspawn error: ${e.message}\n`);
        } catch {
          /* ignore */
        }
      });
      child.on("exit", (code) => {
        const j = loadJob(id) ?? job;
        j.exitCode = code;
        j.endedAt = new Date().toISOString();
        saveJob(j);
      });
      child.unref();
      return jsonResult({
        jobId: id,
        pid: child.pid ?? null,
        output,
        frames: { start, end, total: end - start + 1 },
        outputModuleTemplate: om ?? "(aerender default)",
        project: p.projectPath,
        projectSaved: p.saved,
        log,
        hint: "Poll get_aerender_status with this jobId.",
      });
    },
  },
  {
    name: "get_aerender_status",
    title: "aerender job status",
    description:
      "Status of a background aerender job (from render_with_aerender): running or exit code, frames rendered / total, percent, " +
      "errors and the tail of the log. Without jobId, lists recent jobs.",
    input: {
      jobId: z.string().optional().describe("Job id returned by render_with_aerender. Omit to list recent jobs."),
      tailLines: z.number().int().min(0).max(200).optional().describe("Log lines to return (default 15)."),
    },
    readOnly: true,
    local: async (args) => {
      if (!args.jobId) {
        const jobs = fs
          .readdirSync(jobsDir())
          .filter((f) => f.endsWith(".json"))
          .map((f) => loadJob(f.slice(0, -5)))
          .filter((j): j is AerenderJob => !!j)
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
          .slice(0, 20)
          .map((j) => ({
            jobId: j.id,
            comp: j.comp,
            output: j.output,
            startedAt: j.startedAt,
            running: j.exitCode === undefined && pidAlive(j.pid),
            exitCode: j.exitCode ?? null,
          }));
        return jsonResult({ jobs });
      }
      const j = loadJob(String(args.jobId));
      if (!j) return errorResult(`No aerender job '${args.jobId}'. Call get_aerender_status without jobId to list jobs.`);
      const log = readLog(j.log);
      const prog = parseProgress(log, j.totalFrames);
      const running = j.exitCode === undefined && pidAlive(j.pid);
      const n = Number(args.tailLines ?? 15);
      const tail = log
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .slice(-n);
      let outputExists = false;
      try {
        if (j.output.includes("[#")) {
          const dir = path.dirname(j.output);
          const [pre, post] = path.basename(j.output).split(/\[#+\]/);
          outputExists = fs.readdirSync(dir).some((f) => f.startsWith(pre) && f.endsWith(post));
        } else outputExists = fs.existsSync(j.output);
      } catch {
        /* ignore */
      }
      // aerender exits with 0 even after "aerender Error: ...", so judge by the log and the output too
      const state = running
        ? "running"
        : prog.errors.length && !outputExists
          ? "failed"
          : j.exitCode != null && j.exitCode !== 0
            ? "failed"
            : outputExists || prog.finished
              ? "done"
              : "ended";
      return jsonResult({
        jobId: j.id,
        state,
        running,
        exitCode: j.exitCode ?? null,
        pid: j.pid,
        comp: j.comp,
        output: j.output,
        outputExists,
        ...prog,
        startedAt: j.startedAt,
        endedAt: j.endedAt ?? null,
        log: j.log,
        tail,
      });
    },
  },
  {
    name: "cancel_aerender",
    title: "Cancel aerender job",
    description: "Stop a running background aerender job (kills aerender and its render process).",
    input: { jobId: z.string().describe("Job id returned by render_with_aerender.") },
    destructive: true,
    local: async (args) => {
      const j = loadJob(String(args.jobId));
      if (!j) return errorResult(`No aerender job '${args.jobId}'.`);
      if (!pidAlive(j.pid)) return jsonResult({ jobId: j.id, running: false, note: "Job is not running." });
      try {
        if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(j.pid), "/T", "/F"], { windowsHide: true, timeout: 15_000 });
        else process.kill(j.pid!, "SIGTERM");
      } catch (e) {
        return errorResult(`Could not stop pid ${j.pid}: ${(e as Error).message}`);
      }
      j.exitCode = j.exitCode ?? -2;
      j.endedAt = new Date().toISOString();
      saveJob(j);
      return jsonResult({ jobId: j.id, cancelled: true });
    },
  },
  {
    name: "queue_in_media_encoder",
    title: "Queue in Media Encoder",
    description:
      "Send a comp (or an existing render queue item by index) to Adobe Media Encoder for background encoding; After Effects " +
      "stays usable. Adds the comp to the render queue with outputPath/templates like add_to_render_queue, then calls " +
      "queueInAME. Only that item is sent (others are briefly unqueued). Fails clearly when Media Encoder is not installed. " +
      "validateOnly=true checks everything without launching Media Encoder.",
    input: {
      comp: compRef,
      index: z.number().int().min(1).optional().describe("Existing render queue item to send instead of adding the comp."),
      outputPath: z.string().optional().describe("Absolute output path (required when adding a comp)."),
      outputModuleTemplate: omTemplate,
      renderSettingsTemplate: rsTemplate,
      timeSpan,
      startImmediately: z.boolean().optional().describe("Start encoding in Media Encoder right away (default false)."),
      validateOnly: z.boolean().optional().describe("Validate and report without sending to Media Encoder (an added item is removed again)."),
    },
    timeoutMs: 180_000,
  },
];
