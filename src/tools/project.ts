import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { color, itemRef } from "./_shared.js";

/** project tools - ExtendScript handlers live in jsx/modules/project.jsx. None of them ever opens a dialog. */

const itemsRef = z
  .union([itemRef, z.array(itemRef), z.literal("selected")])
  .describe("One item ref, an array of refs (name, 'Folder/Name' path, or item id), or 'selected' (project panel selection).");

const folderRef = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Folder: name, 'Folder/Sub' path, item id, or 'root'. Omit for the project root.");

const dirtyHandling = {
  saveCurrent: z
    .union([z.boolean(), z.string()])
    .optional()
    .describe("Save the open project first: true = save to its own file (fails if it was never saved), or a .aep path (save as)."),
  discardChanges: z
    .boolean()
    .optional()
    .describe("Required (true) when the open project has unsaved changes and saveCurrent is not given; those changes are lost."),
  overwrite: z.boolean().optional().describe("Allow saveCurrent to replace an existing different .aep file."),
};

const importOpts = {
  importAs: z
    .enum(["footage", "comp", "comp_cropped_layers", "project"])
    .optional()
    .describe(
      "How to import: footage (default for media), comp / comp_cropped_layers (layered PSD/AI as a composition), project (.aep into this project). " +
        "Fails listing the possible modes if the file can't be imported that way."
    ),
  sequence: z.boolean().optional().describe("Import as an image sequence: path = any frame of a numbered sequence (e.g. shot_0001.png)."),
  forceAlphabetical: z.boolean().optional().describe("Image sequence: use alphabetical order instead of numbers."),
  folder: folderRef.describe("Project folder to put the imported item(s) in (name/path/id). Omit for the root."),
};

export const tools: ToolDef[] = [
  {
    name: "get_project_info",
    title: "Project info",
    description:
      "Summary of the open project: file path (null if never saved), dirty flag, color settings (bitsPerChannel, workingSpace, " +
      "workingGamma, linearBlending, linearizeWorkingSpace), time display (timeDisplayType, framesCountType, feet+frames, " +
      "footage timecode start, displayStartFrame), expression engine, GPU engine, item counts by kind (composition/folder/footage/" +
      "still/video/audio/solid/placeholder/missing), render queue size, active item and project panel selection.",
    input: {},
    readOnly: true,
  },
  {
    name: "list_items",
    title: "List project items",
    description:
      "List project items with filters. Each entry: id, name, type, kind (composition|folder|solid|placeholder|still|video|audio), " +
      "path, size, duration, fps, usedIn count, file + missing flag for footage. Use the ids in other tools. Default limit 200.",
    input: {
      type: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("Kind(s): composition, folder, footage (any file footage), still, video, audio, solid, placeholder."),
      folder: folderRef.describe("Only items inside this folder (name/path/id or 'root')."),
      recursive: z.boolean().optional().describe("With folder: include subfolders' contents (default true)."),
      name: z.string().optional().describe("Case-insensitive substring of the item name."),
      nameRegex: z.string().optional().describe("Regular expression tested against the item name (case-insensitive by default)."),
      regexFlags: z.string().optional().describe("Flags for nameRegex (default 'i'; pass '' for case-sensitive)."),
      missingOnly: z.boolean().optional().describe("Only footage whose file is missing."),
      unusedOnly: z.boolean().optional().describe("Only comps/footage not used in any composition."),
      selectedOnly: z.boolean().optional().describe("Only items selected in the Project panel."),
      limit: z.number().int().positive().optional().describe("Max items returned (default 200)."),
      offset: z.number().int().min(0).optional().describe("Skip this many matches (paging)."),
    },
    readOnly: true,
  },
  {
    name: "get_item_info",
    title: "Project item details",
    description:
      "Full details for one project item. Footage: source file / missingFootagePath, interpretation (alphaMode, premulColor, " +
      "invertAlpha, hasAlpha, native/conform/display frame rate, loop, field separation, pulldown, pixel aspect), proxy. " +
      "Comps: comp summary. AV items: usedIn [{id,name}] of comps that use it. Folders: children (limit, default 100).",
    input: {
      item: itemRef,
      limit: z.number().int().positive().optional().describe("Folders: max children listed (default 100)."),
    },
    readOnly: true,
  },
  {
    name: "find_missing_footage",
    title: "Find missing footage",
    description:
      "List file-based footage items whose source files are missing, with the original path AE expected (missingFootagePath) " +
      "and how often each is used. Placeholders are excluded unless includePlaceholders.",
    input: { includePlaceholders: z.boolean().optional().describe("Also list placeholder items (AE treats them as missing).") },
    readOnly: true,
  },
  {
    name: "list_color_profiles",
    title: "List color profiles",
    description: "Color profile names valid for set_project_settings workingSpace (plus the current one). Optional substring filter.",
    input: { filter: z.string().optional().describe("Case-insensitive substring, e.g. 'rec.709' or 'srgb'.") },
    readOnly: true,
  },
  {
    name: "set_project_settings",
    title: "Project settings",
    description:
      "Change project settings (File > Project Settings) without a dialog. Pass only what should change; returns the changed keys " +
      "and the new project info. Unsupported settings in this AE version fail with a clear message.",
    input: {
      bitsPerChannel: z.union([z.literal(8), z.literal(16), z.literal(32)]).optional().describe("Color depth: 8, 16 or 32 (float)."),
      workingSpace: z.string().optional().describe("Working color space name from list_color_profiles, e.g. 'sRGB IEC61966-2.1', or 'None'."),
      workingGamma: z.union([z.literal(2.2), z.literal(2.4)]).optional().describe("Working gamma 2.2 or 2.4 (when workingSpace is None)."),
      linearizeWorkingSpace: z.boolean().optional().describe("Linearize the working space."),
      linearBlending: z.boolean().optional().describe("Blend colors using 1.0 gamma."),
      compensateForSceneReferredProfiles: z.boolean().optional().describe("Compensate for scene-referred profiles."),
      timeDisplayType: z.enum(["timecode", "frames"]).optional().describe("Time display style."),
      framesCountType: z.enum(["start_0", "start_1", "timecode_conversion"]).optional().describe("Frame numbering when displaying frames."),
      framesUseFeetFrames: z.boolean().optional().describe("Display frames as feet+frames."),
      feetFramesFilmType: z.enum(["16mm", "35mm"]).optional().describe("Film type for feet+frames."),
      footageTimecodeDisplayStartType: z.enum(["source", "zero"]).optional().describe("Footage start time: from source media or 0."),
      displayStartFrame: z.union([z.literal(0), z.literal(1)]).optional().describe("Number frames starting at 0 or 1."),
      expressionEngine: z.enum(["extendscript", "javascript-1.0"]).optional().describe("Expression engine."),
    },
  },
  {
    name: "new_project",
    title: "New project",
    description:
      "Close the open project and start a new empty one. If the open project has unsaved changes you MUST pass saveCurrent " +
      "(true or a .aep path) or discardChanges:true, otherwise it fails (no Save dialog is ever shown). Affects everything open in AE.",
    input: { ...dirtyHandling },
    destructive: true,
  },
  {
    name: "open_project",
    title: "Open project",
    description:
      "Open a .aep/.aepx (or .aet template) file, replacing the open project. Same unsaved-changes rule as new_project: " +
      "pass saveCurrent or discardChanges:true when the open project is dirty. Warning dialogs during open are suppressed.",
    input: { path: z.string().describe("Absolute path of the project file to open."), ...dirtyHandling },
    destructive: true,
    timeoutMs: 300_000,
  },
  {
    name: "save_project",
    title: "Save project",
    description:
      "Save the open project. No args = save to its current file (fails if it was never saved: pass 'path', no dialog). " +
      "path = save as (the open project then points to the new file; existing other files need overwrite:true). " +
      "incremental = save as '<name>_001.aep', '_002', ... next to the current file (or next to 'path'). " +
      "asCopy + path = copy the saved .aep on disk to 'path' without changing which file is open (needs saveFirst:true if dirty).",
    input: {
      path: z.string().optional().describe("Target .aep/.aepx path ('.aep' is appended if missing). Folders are created."),
      incremental: z.boolean().optional().describe("Save with the next free _NNN suffix."),
      asCopy: z.boolean().optional().describe("Write a copy to 'path'; the open project keeps its file."),
      saveFirst: z.boolean().optional().describe("asCopy only: save the open project to its own file first if it has unsaved changes."),
      overwrite: z.boolean().optional().describe("Allow replacing an existing different file at 'path'."),
    },
    destructive: true,
    timeoutMs: 300_000,
  },
  {
    name: "close_project",
    title: "Close project",
    description:
      "Close the open project (AE is left with an empty untitled project). Dirty projects need saveCurrent (true or path) or " +
      "discardChanges:true; never shows a dialog.",
    input: { ...dirtyHandling },
    destructive: true,
  },
  {
    name: "import_file",
    title: "Import file",
    description:
      "Import one file (footage, image, image sequence, audio, layered PSD/AI as comp, or another .aep) into the project. " +
      "Fails clearly if the file is missing or can't be imported as requested. Returns the main item plus every item created " +
      "(e.g. the layers folder of a comp import).",
    input: {
      path: z.string().describe("Absolute file path (for a sequence: any frame of it)."),
      ...importOpts,
      name: z.string().optional().describe("Rename the imported item."),
    },
    timeoutMs: 300_000,
  },
  {
    name: "import_files",
    title: "Import many files",
    description:
      "Import several files with the same options in one call. Continues past failures (stopOnError to stop) and returns " +
      "imported items and per-file errors.",
    input: {
      paths: z.array(z.string()).min(1).describe("Absolute file paths."),
      ...importOpts,
      stopOnError: z.boolean().optional().describe("Stop at the first failed file (default false)."),
    },
    timeoutMs: 600_000,
  },
  {
    name: "import_placeholder",
    title: "Import placeholder",
    description: "Create a placeholder footage item (stand-in for media you will add later). Defaults 1920x1080, 30 fps, 10 s.",
    input: {
      name: z.string().describe("Placeholder name."),
      width: z.number().int().positive().optional().describe("Width in px (default 1920)."),
      height: z.number().int().positive().optional().describe("Height in px (default 1080)."),
      frameRate: z.number().positive().optional().describe("Frames per second (default 30)."),
      duration: z.number().positive().optional().describe("Duration in seconds (default 10)."),
      folder: folderRef,
    },
  },
  {
    name: "create_folder",
    title: "Create folder",
    description: "Create a folder in the Project panel, optionally inside another folder. reuseExisting returns an existing same-named folder.",
    input: {
      name: z.string().describe("Folder name."),
      parent: folderRef.describe("Parent folder (name/path/id). Omit for the root."),
      reuseExisting: z.boolean().optional().describe("If a folder with this name already exists in the parent, return it instead."),
    },
  },
  {
    name: "move_items",
    title: "Move items to folder",
    description: "Move project items into a folder (or back to the root). A folder cannot be moved into itself or its subfolders.",
    input: {
      items: itemsRef,
      folder: folderRef.describe("Destination folder (name/path/id) or 'root' (default)."),
    },
  },
  {
    name: "rename_item",
    title: "Rename item",
    description: "Rename a project item (comp, footage, solid, folder).",
    input: { item: itemRef, name: z.string().min(1).describe("New name.") },
  },
  {
    name: "delete_items",
    title: "Delete items",
    description:
      "Delete project items (removes them from every comp that uses them). Non-empty folders need allowNonEmptyFolders:true " +
      "(their contents are deleted too). Undoable in AE. Returns what was removed.",
    input: {
      items: itemsRef,
      allowNonEmptyFolders: z.boolean().optional().describe("Allow deleting folders together with their contents."),
    },
    destructive: true,
  },
  {
    name: "set_item_label",
    title: "Set item label / comment",
    description: "Set the label color (0 = none, 1-16 = label colors from Preferences > Labels) and/or the comment of project items.",
    input: {
      items: itemsRef,
      label: z.number().int().min(0).max(16).optional().describe("Label index 0-16."),
      comment: z.string().optional().describe("Project panel comment text."),
    },
  },
  {
    name: "select_items",
    title: "Select project items",
    description: "Select items in the Project panel (replaces the selection unless addToSelection). items 'none' or [] clears it.",
    input: {
      items: z.union([itemsRef, z.literal("none"), z.array(itemRef).length(0)]).describe("Items to select, or 'none'."),
      addToSelection: z.boolean().optional().describe("Keep the current selection and add to it."),
    },
  },
  {
    name: "replace_footage",
    title: "Replace footage",
    description:
      "Replace a footage item's source everywhere it is used. mode: file (default; new file at 'path'), sequence (image sequence " +
      "starting at 'path'), solid (color/name/width/height/pixelAspect), placeholder (name/width/height/frameRate/duration). " +
      "Unspecified sizes keep the item's current values.",
    input: {
      item: itemRef,
      mode: z.enum(["file", "sequence", "solid", "placeholder"]).optional().describe("Replacement kind (default file)."),
      path: z.string().optional().describe("file / sequence: absolute path of the new file (or first frame)."),
      forceAlphabetical: z.boolean().optional().describe("sequence: alphabetical order."),
      color: color.optional().describe("solid: color (default mid grey)."),
      name: z.string().optional().describe("New item name (solid/placeholder name, or rename after a file replace)."),
      width: z.number().int().positive().optional().describe("solid/placeholder width."),
      height: z.number().int().positive().optional().describe("solid/placeholder height."),
      pixelAspect: z.number().positive().optional().describe("solid pixel aspect ratio."),
      frameRate: z.number().positive().optional().describe("placeholder fps."),
      duration: z.number().positive().optional().describe("placeholder duration in seconds."),
    },
    destructive: true,
  },
  {
    name: "reload_footage",
    title: "Reload footage",
    description: "Reload file-based footage from disk (after the files changed). Pass items, or all:true for every file footage item.",
    input: {
      items: z.union([itemsRef, z.literal("all")]).optional().describe("Footage items to reload, or 'all'."),
      all: z.boolean().optional().describe("Reload every file-based footage item."),
    },
  },
  {
    name: "set_footage_interpretation",
    title: "Interpret footage",
    description:
      "Change footage interpretation (Interpret Footage dialog) for one or more footage items: alpha handling, conform frame " +
      "rate, looping, fields, 3:2 pulldown removal, pixel aspect. Returns the new interpretation of each item.",
    input: {
      items: itemsRef,
      alphaMode: z.enum(["ignore", "straight", "premultiplied"]).optional().describe("Alpha interpretation."),
      premulColor: color.optional().describe("Matte color for premultiplied alpha."),
      invertAlpha: z.boolean().optional().describe("Invert the alpha channel."),
      guessAlphaMode: z.boolean().optional().describe("Let AE guess the alpha mode (applied before alphaMode)."),
      conformFrameRate: z.number().min(0).optional().describe("Assume this frame rate (0 = use the file's native rate). Not for stills."),
      loop: z.number().int().min(1).max(9999).optional().describe("Number of times the footage loops."),
      fieldSeparation: z.enum(["off", "upper", "lower"]).optional().describe("Separate fields: off, upper field first, lower field first. 'off' also resets removePulldown to OFF."),
      highQualityFieldSeparation: z.boolean().optional().describe("High-quality field separation."),
      guessPulldown: z.enum(["PULLDOWN_3_2", "ADVANCE_24P"]).optional().describe("Guess the pulldown phase (needs fields separated)."),
      removePulldown: z
        .string()
        .optional()
        .describe("Pulldown phase to remove: 'OFF' or a PulldownPhase name (WSSWW, SSWWW, SWWWS, WWWSS, WWSSW, WWWSW_24P_ADVANCE, ...). Needs fieldSeparation upper/lower."),
      pixelAspect: z.number().positive().optional().describe("Pixel aspect ratio, e.g. 1 (square), 2 (anamorphic 2:1)."),
    },
  },
  {
    name: "set_proxy",
    title: "Set proxy",
    description:
      "Manage the proxy of a footage item or comp: set it from a file (path; sequence:true for an image sequence), a solid or " +
      "a placeholder, clear it (clear:true), and/or toggle useProxy.",
    input: {
      item: itemRef,
      path: z.string().optional().describe("Proxy file (or first frame of a sequence)."),
      sequence: z.boolean().optional().describe("Treat path as an image sequence."),
      forceAlphabetical: z.boolean().optional().describe("Sequence: alphabetical order."),
      solid: z
        .object({ color: color.optional(), name: z.string().optional(), width: z.number().optional(), height: z.number().optional(), pixelAspect: z.number().optional() })
        .optional()
        .describe("Use a solid as proxy."),
      placeholder: z
        .object({ name: z.string().optional(), width: z.number().optional(), height: z.number().optional(), frameRate: z.number().optional(), duration: z.number().optional() })
        .optional()
        .describe("Use a placeholder as proxy."),
      clear: z.boolean().optional().describe("Remove the proxy."),
      useProxy: z.boolean().optional().describe("Turn proxy use on/off."),
    },
  },
  {
    name: "remove_unused_footage",
    title: "Remove unused footage",
    description: "File > Dependencies > Remove Unused Footage: delete every footage item not used in any comp. Returns the count removed.",
    input: {},
    destructive: true,
  },
  {
    name: "reduce_project",
    title: "Reduce project",
    description:
      "File > Dependencies > Reduce Project: keep only the given compositions and everything they use; delete all other items. " +
      "Returns the count removed.",
    input: { keep: z.union([itemRef, z.array(itemRef).min(1)]).describe("Composition(s) to keep (name/path/id).") },
    destructive: true,
  },
  {
    name: "consolidate_footage",
    title: "Consolidate footage",
    description: "File > Dependencies > Consolidate All Footage: merge duplicate footage items that point at the same file. Returns the count removed.",
    input: {},
    destructive: true,
  },
  {
    name: "collect_files",
    title: "Collect files",
    description:
      "Copy the project's footage files (and a copy of the saved .aep) into targetFolder, like File > Dependencies > Collect Files, " +
      "WITHOUT changing the open project or its file path. Footage goes to <targetFolder>/<footageFolderName>/ (image sequences " +
      "get their own subfolder with all frames). The .aep copy still points at the ORIGINAL footage paths; the tool also writes " +
      "collect-report.json (item -> original/copied path) and relink-collected.jsx, which relinks every footage item to the copied " +
      "files when run (File > Scripts > Run Script File, or run_script_file) after opening the copy. Proxies are not collected. " +
      "Copying blocks AE while it runs: use dryRun first to see file count and total bytes.",
    input: {
      targetFolder: z.string().describe("Destination folder (created if missing)."),
      footageFolderName: z.string().optional().describe("Footage subfolder name (default 'Footage')."),
      comps: z.union([itemRef, z.array(itemRef)]).optional().describe("Only footage used (also via nested precomps) by these comps."),
      usedOnly: z.boolean().optional().describe("Without comps: skip footage not used in any comp."),
      includeProject: z.boolean().optional().describe("Copy the saved .aep too (default true; skipped with a warning if never saved)."),
      saveFirst: z.boolean().optional().describe("Save the open project to its own file first if it has unsaved changes."),
      overwrite: z.boolean().optional().describe("Replace files that already exist in the target (default: skip them)."),
      dryRun: z.boolean().optional().describe("Only report what would be copied (no files written)."),
    },
    destructive: true,
    timeoutMs: 600_000,
  },
];
