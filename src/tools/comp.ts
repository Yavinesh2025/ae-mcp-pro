import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { color, compRef, compRefRequired, itemRef, layersRef, time, timeOptional } from "./_shared.js";

/** comp tools - see jsx/modules/comp.jsx for the ExtendScript handlers. */

const folderRef = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Project folder name, 'A/B' path or id. A missing name/path is created at the project root.");

const PRESETS =
  "'1080p' (1920x1080), '720p', '4k'/'uhd' (3840x2160), 'dci4k' (4096x2160), '2k', '1440p', '8k', '480p', " +
  "'instagram_square' (1080x1080), 'instagram_portrait' (1080x1350), 'instagram_story'/'instagram_reel'/'youtube_short'/'tiktok'/'vertical' (1080x1920), " +
  "'youtube', 'twitter' (1280x720), 'facebook_cover' (1640x624)";

export const tools: ToolDef[] = [
  {
    name: "create_comp",
    title: "Create composition",
    description:
      "Create a new composition. Size comes from 'preset' or width/height (default 1920x1080), 30 fps, 10 s, square pixels. " +
      "Optionally put it in a project folder (created if missing) and open it in the viewer. Returns the full comp description (id, settings).",
    input: {
      name: z.string().optional().describe("Comp name (default 'Comp N')."),
      preset: z.string().optional().describe(`Size preset; width/height override it. Valid: ${PRESETS}.`),
      width: z.number().int().optional().describe("Width in pixels (4-30000)."),
      height: z.number().int().optional().describe("Height in pixels (4-30000)."),
      pixelAspect: z.number().optional().describe("Pixel aspect ratio (default 1)."),
      duration: timeOptional.describe("Duration: seconds, '120f' frames or timecode (default 10 s)."),
      frameRate: z.number().optional().describe("Frames per second (default 30)."),
      bgColor: color.optional().describe("Background color '#RRGGBB' or [r,g,b] (default black)."),
      folder: folderRef,
      open: z.boolean().optional().describe("Open the new comp in the viewer (makes it active). Default false."),
    },
  },
  {
    name: "list_comps",
    title: "List compositions",
    description:
      "List compositions in the project with a summary (id, name, folder path, size, fps, duration, layer count, how many comps use it). " +
      "Filter by name substring, folder (includes subfolders) or unused-only.",
    input: {
      name: z.string().optional().describe("Case-insensitive substring of the comp name."),
      folder: z.union([z.string(), z.number()]).optional().describe("Only comps inside this project folder (name, path or id)."),
      unusedOnly: z.boolean().optional().describe("Only comps not nested in any other comp (top-level comps)."),
      limit: z.number().int().optional().describe("Max comps returned (default 200). 'total' still counts all matches."),
    },
    readOnly: true,
  },
  {
    name: "get_comp_info",
    title: "Composition info",
    description:
      "Full settings of a composition (size, fps, duration, work area, current time, motion blur / shutter settings, renderer and valid renderers, " +
      "resolution, flags), a compact layer list (index, name, type, in/out, parent index, source), comp marker count and which comps use it.",
    input: {
      comp: compRef,
      layerLimit: z.number().int().optional().describe("Max layers listed (default 100)."),
    },
    readOnly: true,
  },
  {
    name: "set_comp_settings",
    title: "Set composition settings",
    description:
      "Change any composition settings in one call; only passed keys change. Returns the list of changed keys and the new settings. " +
      "Note: changing width/height here does NOT move layers (use resize_comp to scale content, crop_comp_to_region to crop).",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Rename the comp."),
      width: z.number().int().optional().describe("Width in px (4-30000). Layers are not moved."),
      height: z.number().int().optional().describe("Height in px (4-30000). Layers are not moved."),
      pixelAspect: z.number().optional().describe("Pixel aspect ratio, e.g. 1 or 0.9."),
      duration: timeOptional.describe("Comp duration (seconds, 'Nf' or timecode). For layer-aware changes use set_comp_duration."),
      frameRate: z.number().optional().describe("Frames per second (1-999)."),
      bgColor: color.optional().describe("Background color."),
      motionBlur: z.boolean().optional().describe("Comp motion blur switch (enables blur for layers with their MB switch on)."),
      shutterAngle: z.number().optional().describe("Shutter angle in degrees (0-720)."),
      shutterPhase: z.number().optional().describe("Shutter phase in degrees (-360 to 360)."),
      motionBlurSamplesPerFrame: z.number().int().optional().describe("Motion blur samples per frame (2-64)."),
      motionBlurAdaptiveSampleLimit: z.number().int().optional().describe("Adaptive sample limit (16-256)."),
      frameBlending: z.boolean().optional().describe("Comp frame blending switch."),
      draft3d: z.boolean().optional().describe("Draft 3D mode."),
      renderer: z
        .string()
        .optional()
        .describe("3D renderer: 'classic3d', 'advanced3d', 'cinema4d', or a raw id from get_comp_info.renderers (e.g. 'ADBE Advanced 3d')."),
      resolutionFactor: z
        .union([z.number().int(), z.array(z.number().int()).length(2), z.enum(["full", "half", "third", "quarter"])])
        .optional()
        .describe("Preview resolution: 'full'|'half'|'third'|'quarter', a factor (2 = half) or [x,y]."),
      displayStartTime: timeOptional.describe("Timecode/frame number the comp timeline starts at (seconds)."),
      preserveNestedFrameRate: z.boolean().optional().describe("Preserve frame rate when nested or in render queue."),
      preserveNestedResolution: z.boolean().optional().describe("Preserve resolution when nested."),
      hideShyLayers: z.boolean().optional().describe("Hide layers whose shy switch is on in the timeline."),
      dropFrame: z.boolean().optional().describe("Drop-frame timecode (29.97/59.94 fps)."),
    },
  },
  {
    name: "duplicate_comp",
    title: "Duplicate composition",
    description:
      "Duplicate a composition. With deep=true, nested precomps are duplicated recursively too and the copies are relinked, so the new " +
      "comp tree is fully independent of the original (each shared precomp is copied once).",
    input: {
      comp: compRef,
      newName: z.string().optional().describe("Name of the duplicate (default: AE's auto name, e.g. 'Main 2')."),
      deep: z.boolean().optional().describe("Also duplicate all nested precomps recursively and relink them (default false)."),
      nestedSuffix: z.string().optional().describe("deep only: suffix added to duplicated precomp names, e.g. ' v2' (default: AE's auto name)."),
      folder: folderRef,
    },
  },
  {
    name: "open_comp",
    title: "Open composition in viewer",
    description: "Open a composition in the Composition viewer and make it the active item (what 'active comp' refers to). Optionally jump to a time.",
    input: {
      comp: compRefRequired,
      time: timeOptional.describe("Optional time to move the playhead to."),
    },
  },
  {
    name: "set_current_time",
    title: "Set current time (playhead)",
    description: "Move a composition's current-time indicator (playhead) to a time. Affects what get/preview tools see 'now'.",
    input: {
      comp: compRef,
      time: time.describe("Time: seconds, '12f' frames or 'HH:MM:SS:FF' timecode (0 to comp duration)."),
    },
  },
  {
    name: "set_work_area",
    title: "Set work area",
    description:
      "Set the composition work area (the range used by previews and default renders). Give start plus end or duration; " +
      "giving only start keeps the current end.",
    input: {
      comp: compRef,
      start: timeOptional.describe("Work area start (default: current start)."),
      end: timeOptional.describe("Work area end (exclusive of duration; must be after start)."),
      duration: timeOptional.describe("Work area length (alternative to end)."),
    },
  },
  {
    name: "trim_comp_to_work_area",
    title: "Trim comp to work area",
    description:
      "Like Composition > Trim Comp to Work Area: the comp duration becomes the work area length and all layers (and comp markers) " +
      "shift earlier so the work area start becomes time 0. Locked layers are handled.",
    input: {
      comp: compRef,
      shiftMarkers: z.boolean().optional().describe("Also shift comp markers (default true)."),
    },
  },
  {
    name: "precompose",
    title: "Pre-compose layers",
    description:
      "Pre-compose layers into a new composition (Layer > Pre-compose). moveAllAttributes=true (default) moves effects/masks/transforms into " +
      "the new comp, which gets the parent comp's size; false (single layer only) leaves attributes on the precomp layer and sizes the new comp " +
      "to the layer. Returns the new comp and the precomp layer that replaced the layers.",
    input: {
      comp: compRef,
      layers: layersRef,
      name: z.string().optional().describe("Name of the new comp (default '<first layer name> Comp')."),
      moveAllAttributes: z.boolean().optional().describe("Move all attributes into the new comp (default true)."),
      openNew: z.boolean().optional().describe("Open the new comp in the viewer (default false)."),
      folder: folderRef,
    },
  },
  {
    name: "create_comp_from_footage",
    title: "Create comp(s) from footage",
    description:
      "Create compositions from project footage items (or all footage in a folder). mode 'single' = one comp containing all items as layers " +
      "(first item on top; with sequence=true they play one after another, optionally overlapping); mode 'each' = one comp per item named after it. " +
      "Size/fps come from the first video item; stills use stillDuration and the fallback frameRate.",
    input: {
      items: z.union([itemRef, z.array(itemRef)]).describe("Footage items (name, path or id), or a folder to use all its footage."),
      mode: z.enum(["single", "each"]).optional().describe("'single' (default) or 'each'."),
      name: z.string().optional().describe("single mode: comp name (default: first item's name)."),
      namePrefix: z.string().optional().describe("each mode: prefix for the comp names."),
      sequence: z.boolean().optional().describe("single mode: place layers one after another in time (default false = all start at 0)."),
      overlap: timeOptional.describe("sequence: overlap between consecutive layers (seconds/frames, default 0)."),
      width: z.number().int().optional().describe("Override comp width."),
      height: z.number().int().optional().describe("Override comp height."),
      frameRate: z.number().optional().describe("Frame rate for comps of stills only, or override for all if given (default: from footage, else 30)."),
      stillDuration: timeOptional.describe("Duration of still images (default 5 s)."),
      duration: timeOptional.describe("Override the comp duration (default: footage length or sum in sequence mode)."),
      folder: folderRef,
      open: z.boolean().optional().describe("single mode: open the comp in the viewer."),
    },
  },
  {
    name: "get_comp_flowchart",
    title: "Comp flowchart (nesting tree)",
    description:
      "Nesting tree of a composition: its precomps recursively (with the layer indexes that use each), plus the reverse tree of comps that use it. " +
      "With project=true, returns the trees of all top-level comps instead. Optionally lists footage sources per comp.",
    input: {
      comp: compRef,
      project: z.boolean().optional().describe("Return trees for every top-level comp (comp is ignored)."),
      depth: z.number().int().optional().describe("Max nesting depth to expand (default 8)."),
      includeFootage: z.boolean().optional().describe("Also list footage/solid sources per comp (default false)."),
      maxNodes: z.number().int().optional().describe("Stop expanding after this many comp nodes (default 400)."),
    },
    readOnly: true,
  },
  {
    name: "resize_comp",
    title: "Resize / scale composition",
    description:
      "Scale a composition and everything in it (like the classic 'Scale Composition' script): unparented layers are scaled around the top-left " +
      "via a temporary 3D null, the comp size changes, and camera zoom/focus distance/aperture are scaled. Give a 'scale' factor, or width and/or " +
      "height (one side keeps the aspect ratio; both sides may scale non-uniformly). Pixel-based effect values are not scaled.",
    input: {
      comp: compRef,
      scale: z.number().optional().describe("Uniform factor, e.g. 0.5 (half) or 2 (double)."),
      width: z.number().int().optional().describe("New width in px."),
      height: z.number().int().optional().describe("New height in px."),
      scaleCameras: z.boolean().optional().describe("Scale camera zoom/focus/aperture (default true)."),
    },
  },
  {
    name: "set_comp_duration",
    title: "Set comp duration (layer-aware)",
    description:
      "Change a composition's duration. When lengthening, layers that ended at the old end are extended to the new end (extendLayers, default true) " +
      "and a work area that ended at the old end follows. recursive=true also lengthens nested precomps that are too short (and their layers). " +
      "Footage layers can only be extended up to their source length; those are reported in notExtended.",
    input: {
      comp: compRef,
      duration: time.describe("New duration: seconds, 'Nf' frames or timecode."),
      extendLayers: z.boolean().optional().describe("Extend layers ending at the old end (default true)."),
      recursive: z.boolean().optional().describe("Also lengthen nested precomps as needed (default false)."),
    },
  },
  {
    name: "find_comp_usage",
    title: "Find where an item is used",
    description:
      "Find which compositions use a comp or footage item, with the layer indexes/names that reference it. transitive=true also lists every " +
      "comp that contains it indirectly (ancestors up the nesting chain).",
    input: {
      item: itemRef.describe("Comp or footage item: name, 'Folder/Name' path or id."),
      transitive: z.boolean().optional().describe("Also list indirect (ancestor) comps."),
    },
    readOnly: true,
  },
  {
    name: "crop_comp_to_region",
    title: "Crop comp to region",
    description:
      "Crop a composition to a rectangle given in current comp pixels (left, top, width, height): the comp is resized and every unparented layer " +
      "(including keyframes, cameras' points of interest) is shifted by -left/-top so the content stays in place. Layers driven by position " +
      "expressions are reported in notes.",
    input: {
      comp: compRef,
      left: z.number().optional().describe("Left edge of the region in px (default 0)."),
      top: z.number().optional().describe("Top edge of the region in px (default 0)."),
      width: z.number().int().describe("Region width in px = new comp width."),
      height: z.number().int().describe("Region height in px = new comp height."),
    },
  },
  {
    name: "get_comp_layers_at_time",
    title: "Layers active at a time",
    description:
      "List the layers whose in/out range covers a given time, each with 'rendered' (enabled, not hidden by solo, not a guide/null/camera/light/audio-only). " +
      "Useful to know what is on screen at a frame.",
    input: {
      comp: compRef,
      time: timeOptional.describe("Time to check (default: the comp's current time)."),
      onlyVisible: z.boolean().optional().describe("Only layers that actually render at that time."),
    },
    readOnly: true,
  },
];
