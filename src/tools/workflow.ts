import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { compRef, itemRef, layerRef, layersRef, propPath, anyValue } from "./_shared.js";

/** Optional comp that means "whole project" when omitted (unlike compRef, which defaults to the active comp). */
const compOrProject = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Composition name, 'Folder/Name' path, or item id. Omit to scan every composition in the project.");

const steps = z.number().int().min(1).max(100).optional().describe("How many steps (default 1, max 100).");

/** Shared rename arguments (layers and project items). */
const renameArgs = {
  pattern: z
    .string()
    .optional()
    .describe(
      "New-name template. Tokens: {name} (current name after find/replace), {orig} (original name), {n} counter, " +
        "{n:3} zero-padded counter, {type}, {id}; layers also {comp} and {index}; items also {folder}. Example: '{comp}_{type}_{n:2}'."
    ),
  find: z.string().optional().describe("Text to find in the name (literal unless regex=true). Replaced by 'replace'."),
  replace: z.string().optional().describe("Replacement for 'find' (default ''). With regex=true you can use $1, $2 groups."),
  regex: z.boolean().optional().describe("Treat 'find' as a JavaScript regular expression (default false)."),
  caseSensitive: z.boolean().optional().describe("Case-sensitive find (default true)."),
  prefix: z.string().optional().describe("Text added before the name."),
  suffix: z.string().optional().describe("Text added after the name."),
  case: z.enum(["upper", "lower", "title", "sentence"]).optional().describe("Change letter case (applied last)."),
  start: z.number().optional().describe("First {n} value (default 1)."),
  step: z.number().optional().describe("{n} increment (default 1)."),
  filter: z
    .string()
    .optional()
    .describe("Only rename names containing this text (case-insensitive), or matching '/regex/flags', e.g. '/^BG/i'."),
  dryRun: z.boolean().optional().describe("Only preview the from -> to list, change nothing (default false)."),
};

const controlType = z.enum(["slider", "angle", "checkbox", "color", "point", "point3d", "layer", "dropdown"]);

/** workflow tools - see jsx/modules/workflow.jsx for the ExtendScript handlers. */
export const tools: ToolDef[] = [
  {
    name: "undo",
    title: "Undo",
    description:
      "Undo the last action(s) in After Effects (Edit > Undo, command id 16). Every mutating MCP call is ONE undo step named " +
      "'MCP: <tool>', so steps=1 reverts the whole previous tool call. Use after a mistaken change.",
    input: { steps },
    destructive: true,
  },
  {
    name: "redo",
    title: "Redo",
    description: "Redo the last undone action(s) (Edit > Redo, command id 2035).",
    input: { steps },
    destructive: true,
  },
  {
    name: "find_menu_command",
    title: "Find menu command ids",
    description:
      "Look up After Effects menu command ids by exact English menu text (app.findMenuCommandId), e.g. 'Deselect All' -> 2004. " +
      "Returns id 0 when not found. Note: 'Undo' resolves to Edit > Purge > Undo, not Edit > Undo (use the undo tool). Read-only.",
    input: {
      names: z.array(z.string()).min(1).describe("Menu item texts exactly as shown in the English UI, e.g. ['Deselect All', 'Select All']."),
    },
    readOnly: true,
  },
  {
    name: "execute_menu_command",
    title: "Execute menu command",
    description:
      "Run any After Effects menu command by its menu text or command id (app.executeCommand) - for actions with no dedicated tool, " +
      "e.g. 'Deselect All', 'Select All', 'Center Anchor Point in Layer Content'. It acts on the ACTIVE " +
      "comp/panel and current selection. SAFETY: commands that would freeze AE behind a modal dialog or quit/replace/save the project " +
      "are refused: any name ending with '...', and Quit/Exit, New/Open/Close Project, Save/Save As/Save a Copy/Increment and Save, " +
      "Revert, Import, Preferences, Project Settings, Collect Files, Purge All Memory & Disk Cache. Ids are only checked against the ids " +
      "of those commands, so pass an id only for commands you know open no dialog. force=true skips the checks (avoid). " +
      "'Undo'/'Redo' by name run Edit > Undo/Redo.",
    input: {
      name: z.string().optional().describe("Exact English menu text, e.g. 'Deselect All'."),
      id: z.number().int().optional().describe("Command id (from find_menu_command). Used when 'name' is not given."),
      force: z.boolean().optional().describe("Run even if the command is on the dialog/quit denylist (default false). Can freeze AE."),
    },
    destructive: true,
  },
  {
    name: "get_selection",
    title: "Get selection",
    description:
      "What is selected right now: active project item, the comp (given or active), its selected layers, selected properties " +
      "(path + layer) with their selected keyframes (index + time in seconds), and selected project items. Read-only.",
    input: {
      comp: compRef,
      detail: z.boolean().optional().describe("Full layer descriptions and property values instead of brief refs (default false)."),
      limit: z.number().int().optional().describe("Max selected properties to list (default 100)."),
    },
    readOnly: true,
  },
  {
    name: "purge_caches",
    title: "Purge caches",
    description:
      "Free memory with app.purge (Edit > Purge). target: 'image' (RAM preview/image cache, default, safe), 'snapshot' (comp " +
      "snapshots), 'undo' (DESTRUCTIVE: erases the undo history, nothing can be undone afterwards), 'all' (all caches INCLUDING undo history).",
    input: {
      target: z.enum(["image", "snapshot", "undo", "all"]).optional().describe("Which cache to purge (default 'image')."),
    },
    destructive: true,
  },
  {
    name: "project_health_report",
    title: "Project health report",
    description:
      "Audit the open project for problems: missing footage (with file path), placeholders, unused footage, empty folders, " +
      "comps with zero layers, duplicate solids (same size + color), layers entirely outside their comp's time range, effects " +
      "from missing plug-ins (matchName not installed), substituted/missing fonts on text layers (AE 24+), and expression errors " +
      "(property path + error). quick=true skips the slow per-property checks (effects, fonts, expressions). Read-only.",
    input: {
      quick: z.boolean().optional().describe("Skip effects/fonts/expression checks (fast). Default false."),
      compLimit: z.number().int().optional().describe("Max comps to scan layer by layer (default 200)."),
      listLimit: z.number().int().optional().describe("Max entries per problem list (default 50); counts are always complete for item-level checks."),
      maxSeconds: z.number().optional().describe("Stop the layer scan after this many seconds (default 30)."),
      maxDepth: z.number().int().optional().describe("Property-tree depth for the expression scan (default 12)."),
    },
    readOnly: true,
    timeoutMs: 180_000,
  },
  {
    name: "find_expression_errors",
    title: "Find expression errors",
    description:
      "List every property whose expression currently errors, in one comp or the whole project: comp, layer, property path, " +
      "AE's error text and the expression (first 200 chars). Expressions are evaluated at the comp's current time. Read-only.",
    input: {
      comp: compOrProject,
      limit: z.number().int().optional().describe("Max errors to return (default 100)."),
      maxSeconds: z.number().optional().describe("Time budget in seconds (default 30)."),
      maxDepth: z.number().int().optional().describe("Property-tree depth to walk (default 12)."),
    },
    readOnly: true,
    timeoutMs: 180_000,
  },
  {
    name: "search_layers",
    title: "Search layers",
    description:
      "Find layers across all comps (or one comp) by any combination of: name (substring, or regex), layer type, effect " +
      "(matchName or name substring), has an expression, label color index, 3D. Returns comp {id,name} + layer {index,id,name,type} " +
      "refs you can pass to other tools. Read-only.",
    input: {
      comp: compOrProject,
      name: z.string().optional().describe("Name substring (case-insensitive by default), a regex when regex=true, or '/re/flags'."),
      regex: z.boolean().optional().describe("Treat 'name' as a regular expression."),
      caseSensitive: z.boolean().optional().describe("Case-sensitive name match (default false)."),
      type: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("Layer type(s): text, shape, solid, null, adjustment, precomp, footage, still, audio, camera, light."),
      effect: z.string().optional().describe("Only layers with this effect: exact matchName (e.g. 'ADBE Gaussian Blur 2') or name substring."),
      hasExpression: z.boolean().optional().describe("true = only layers with at least one expression; false = only layers without."),
      label: z.number().int().min(0).max(16).optional().describe("Label color index (0 = none, 1-16)."),
      threeD: z.boolean().optional().describe("true = only 3D layers; false = only 2D layers."),
      limit: z.number().int().optional().describe("Max matches (default 200)."),
      maxSeconds: z.number().optional().describe("Time budget in seconds (default 30)."),
    },
    readOnly: true,
    timeoutMs: 120_000,
  },
  {
    name: "batch_rename_layers",
    title: "Batch rename layers",
    description:
      "Rename many layers of one comp at once. Order of operations: find/replace -> pattern (tokens) -> prefix/suffix -> case. " +
      "Locked layers are renamed too (temporarily unlocked). Use dryRun=true to preview. Returns the from -> to list.",
    input: {
      comp: compRef,
      layers: layersRef,
      ...renameArgs,
    },
  },
  {
    name: "batch_rename_items",
    title: "Batch rename project items",
    description:
      "Rename many project items (comps, footage, solids, folders) at once, with the same rules as batch_rename_layers " +
      "(find/replace -> pattern -> prefix/suffix -> case). A scope is required: items, folder, selected, type and/or filter. " +
      "Use dryRun=true to preview.",
    input: {
      items: z.array(itemRef).optional().describe("Explicit items to rename (names, paths or ids)."),
      folder: itemRef.optional().describe("Only items inside this folder ('root' = project root)."),
      recursive: z.boolean().optional().describe("With folder: include sub-folders (default true)."),
      selected: z.boolean().optional().describe("Only items selected in the Project panel."),
      type: z
        .union([z.string(), z.array(z.string())])
        .optional()
        .describe("Item kind(s): composition, folder, footage, solid, placeholder, image, video, audio."),
      ...renameArgs,
    },
  },
  {
    name: "organize_project",
    title: "Organize project into folders",
    description:
      "Tidy the Project panel: move items into folders by type. Default folders: comps 'Comps', precomps 'Precomps' (only with " +
      "separatePrecomps), images 'Footage/Images', video 'Footage/Video', audio 'Audio', solids 'Solids', placeholders " +
      "'Footage/Placeholders', other 'Footage/Other' ('/' nests folders; existing folders are reused). Set a category to '' to " +
      "leave those items where they are. By default only items directly in the project root are moved. Use dryRun=true to preview.",
    input: {
      folders: z
        .object({
          comps: z.string().optional(),
          precomps: z.string().optional(),
          images: z.string().optional(),
          video: z.string().optional(),
          audio: z.string().optional(),
          solids: z.string().optional(),
          placeholders: z.string().optional(),
          other: z.string().optional(),
        })
        .optional()
        .describe("Custom folder name per category; '' = don't move that category."),
      separatePrecomps: z.boolean().optional().describe("Comps used inside other comps go to the 'precomps' folder (default false)."),
      scopeFolder: itemRef.optional().describe("Only organize items in this folder (default: project root)."),
      recursive: z.boolean().optional().describe("Also organize items in sub-folders of scopeFolder (default false)."),
      parentFolder: itemRef.optional().describe("Create the category folders inside this folder (default: project root)."),
      dryRun: z.boolean().optional().describe("Only report planned moves and folders (default false)."),
    },
  },
  {
    name: "add_to_essential_graphics",
    title: "Add to Essential Graphics",
    description:
      "Expose layer properties in the comp's Essential Graphics panel (for .mogrt templates / Premiere): " +
      "prop.addToMotionGraphicsTemplateAs(comp, name). Pass layer + property (+ name), or a 'properties' list. Optionally set " +
      "the template name. Returns the comp's controller list.",
    input: {
      comp: compRef,
      layer: layerRef.optional().describe("Layer that owns the property (1-based index, name or {id})."),
      property: propPath.optional(),
      name: z.string().optional().describe("Controller name shown in the Essential Graphics panel (default: AE's '<layer> <property>')."),
      properties: z
        .array(z.object({ layer: layerRef, property: propPath, name: z.string().optional() }))
        .optional()
        .describe("Several properties to add in one call."),
      templateName: z.string().optional().describe("Set the Essential Graphics template name (comp.motionGraphicsTemplateName)."),
    },
  },
  {
    name: "list_essential_graphics",
    title: "List Essential Graphics",
    description: "The comp's Essential Graphics template name and its controllers (index + name). Read-only.",
    input: { comp: compRef },
    readOnly: true,
  },
  {
    name: "export_mogrt",
    title: "Export .mogrt",
    description:
      "Export the comp as a Motion Graphics Template (.mogrt) into a folder; the file is named '<templateName>.mogrt'. " +
      "The project MUST already be saved to a file (otherwise AE opens a Save As dialog, so this tool refuses); with unsaved " +
      "changes pass saveProject=true to save it first. Add controllers with add_to_essential_graphics beforehand.",
    input: {
      comp: compRef,
      folder: z.string().describe("Absolute output folder (created if missing)."),
      templateName: z.string().optional().describe("Template name = file name (default: current template name, or the comp name)."),
      overwrite: z.boolean().optional().describe("Replace an existing file (default false)."),
      saveProject: z.boolean().optional().describe("Save the project to its existing file first if it has unsaved changes (default false)."),
    },
    timeoutMs: 300_000,
  },
  {
    name: "create_control_layer",
    title: "Create control layer",
    description:
      "Create (or reuse) a null named 'Controls' holding Expression Controls (slider, angle, checkbox, color, point, point3d, layer, " +
      "dropdown), set their values, and optionally link target properties to them with generated expressions " +
      "(thisComp.layer(\"Controls\").effect(\"<name>\")(1)). Link modes: replace (value = control; a 1D control fills every " +
      "dimension, e.g. slider -> uniform Scale), add (value + control), multiply (value * control), toggle (checkbox: value or 0), " +
      "or a custom 'expression' where {ctrl} is replaced by the control reference. Existing controls with the same name are " +
      "updated, not duplicated. (To add controls to an arbitrary layer without a null, use the effects module.)",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Control layer name (default 'Controls'). An existing layer with this name is reused."),
      reuse: z.boolean().optional().describe("Reuse an existing layer with that name (default true); false always creates a new null."),
      label: z.number().int().min(0).max(16).optional().describe("Label color index for a newly created null."),
      controls: z
        .array(
          z.object({
            type: controlType.describe("Control kind."),
            name: z.string().describe("Effect name, e.g. 'Size'. Used by links and expressions."),
            value: anyValue.optional().describe("Initial value: number, true/false (checkbox), '#RRGGBB' (color), [x,y] (point), layer ref (layer), 1-based item index (dropdown)."),
            items: z.array(z.string()).optional().describe("Dropdown menu entries (dropdown only, AE 17.0.1+)."),
          })
        )
        .optional()
        .describe("Controls to add (or update) on the layer."),
      links: z
        .array(
          z.object({
            control: z.string().describe("Name of a control on the control layer."),
            layer: layerRef,
            property: propPath,
            mode: z.enum(["replace", "add", "multiply", "toggle"]).optional().describe("How the control drives the property (default replace)."),
            expression: z.string().optional().describe("Custom expression; '{ctrl}' is replaced by the control reference."),
          })
        )
        .optional()
        .describe("Properties to drive from the controls via expressions."),
    },
  },
];
