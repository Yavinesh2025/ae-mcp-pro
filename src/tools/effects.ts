import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { anyValue, compRef, layerRef, layersRef, time } from "./_shared.js";

/** effects tools - see jsx/modules/effects.jsx for the ExtendScript handlers. */

const effectRef = z
  .union([z.number().int(), z.string(), z.object({ index: z.number().int().optional(), name: z.string().optional(), matchName: z.string().optional() })])
  .describe("Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2').");

const paramMap = z
  .record(z.string(), z.union([anyValue, z.null()]))
  .describe(
    "{ param: value }. Keys: param display name (case/punctuation-insensitive), matchName, 1-based index, or 'Topic/Name' for " +
      "params under a section header (e.g. Lumetri 'Vignette/Amount'). Values: numbers in AE scripting units (check min/max with " +
      "get_effect_params; e.g. Drop Shadow Opacity is 0-255, Fill Opacity 0-1), colors '#RRGGBB', checkboxes true/false, " +
      "points [x,y] in layer pixels, popups as 1-based item index, Dropdown Menu Control items by label, layer params by layer " +
      "name/index (0 = none). An object {value?, time?, expression?, keyframes?:[{time,value}]} sets keyframes/expressions."
  );

const layersArg = z
  .union([layerRef, z.array(layerRef), z.enum(["selected", "all"])])
  .optional()
  .describe("Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'.");

export const tools: ToolDef[] = [
  {
    name: "list_available_effects",
    title: "List installed effects",
    description:
      "List effects installed in After Effects (built-in and third-party) with displayName, matchName and category. Filter by " +
      "'search' (matches name, matchName or category) and/or 'category'. mode='categories' returns just the category names with " +
      "counts. Obsolete/uncategorized effects are hidden unless includeObsolete=true. Use the matchName with apply_effect for reliability.",
    input: {
      search: z.string().optional().describe("Case-insensitive text to find in display name, matchName or category."),
      category: z.string().optional().describe("Exact category, e.g. 'Blur & Sharpen', 'Color Correction', 'Expression Controls'."),
      mode: z.enum(["effects", "categories"]).optional().describe("'effects' (default) or 'categories'."),
      includeObsolete: z.boolean().optional().describe("Include obsolete and uncategorized effects (default false)."),
      limit: z.number().int().optional().describe("Max effects returned (default 200)."),
      offset: z.number().int().optional().describe("Skip this many results (paging)."),
    },
    readOnly: true,
  },
  {
    name: "apply_effect",
    title: "Apply effect",
    description:
      "Add an effect to one or more layers. 'effect' is a display name or matchName (case-insensitive); a unique partial name also " +
      "works (e.g. 'gaussian'), otherwise the error lists close matches. Optionally rename it and set params right away. Returns the " +
      "effect's params (first layer) so you can adjust them with set_effect_params. Unknown params are reported as warnings.",
    input: {
      comp: compRef,
      layers: layersArg,
      effect: z.string().describe("Effect display name ('Gaussian Blur') or matchName ('ADBE Gaussian Blur 2')."),
      name: z.string().optional().describe("New name for the effect instance (e.g. 'Main Blur')."),
      params: paramMap.optional(),
      enabled: z.boolean().optional().describe("false = add it switched off."),
    },
  },
  {
    name: "list_layer_effects",
    title: "List a layer's effects",
    description:
      "List the effects on a layer in stack order: index, name, matchName, enabled. includeParams=true adds every param with its " +
      "current value (full=true adds matchName/type/min/max/keys/expressions). Also lists active layer styles.",
    input: {
      comp: compRef,
      layer: layerRef,
      includeParams: z.boolean().optional().describe("Include params and values (default false)."),
      full: z.boolean().optional().describe("With includeParams: full param details."),
    },
    readOnly: true,
  },
  {
    name: "get_effect_params",
    title: "Get effect params",
    description:
      "Every param of one effect: index, name, matchName, value, valueType, min/max, dropdown items, number of keyframes and " +
      "expression. Use it before set_effect_params to learn exact names and value ranges.",
    input: { comp: compRef, layer: layerRef, effect: effectRef },
    readOnly: true,
  },
  {
    name: "set_effect_params",
    title: "Set effect params",
    description:
      "Set one or more params of an effect on a layer. With 'time' each value becomes a keyframe at that time; params that are " +
      "already animated get a keyframe at the current time. Per-param objects can set expressions or several keyframes. Returns " +
      "the new values; problems are listed in 'warnings' (strict=true makes them errors).",
    input: {
      comp: compRef,
      layer: layerRef,
      effect: effectRef,
      params: paramMap,
      time: time.optional().describe("Set values as keyframes at this time (seconds, '12f' or timecode)."),
      strict: z.boolean().optional().describe("Fail on the first unknown/invalid param instead of warning."),
    },
  },
  {
    name: "remove_effect",
    title: "Remove effect",
    description: "Delete effect(s) from one or more layers: by index/name/matchName (or an array of them), or all=true to clear every effect.",
    input: {
      comp: compRef,
      layers: layersArg,
      effect: z.union([effectRef, z.array(effectRef)]).optional().describe("Effect(s) to delete (index, name or matchName)."),
      all: z.boolean().optional().describe("Remove every effect on the layer(s)."),
    },
    destructive: true,
  },
  {
    name: "toggle_effect",
    title: "Enable/disable effect",
    description: "Switch effect(s) on or off (the fx eye). Omit 'enabled' to flip the current state; omit 'effect' to apply to all effects on the layer.",
    input: {
      comp: compRef,
      layer: layerRef,
      effect: z.union([effectRef, z.array(effectRef)]).optional().describe("Effect(s); omit for all."),
      enabled: z.boolean().optional().describe("true = on, false = off, omitted = toggle."),
    },
  },
  {
    name: "rename_effect",
    title: "Rename effect",
    description: "Rename an effect instance on a layer (useful for expression controls: effect(\"Name\")).",
    input: { comp: compRef, layer: layerRef, effect: effectRef, newName: z.string().describe("New effect name.") },
  },
  {
    name: "reorder_effect",
    title: "Reorder effect",
    description: "Move an effect to another position in the layer's effect stack (1 = top, rendered first). Returns the new order.",
    input: { comp: compRef, layer: layerRef, effect: effectRef, moveTo: z.number().int().describe("New 1-based position.") },
  },
  {
    name: "duplicate_effect",
    title: "Duplicate effect",
    description: "Duplicate an effect on the same layer (with its values, keyframes and expressions). Optionally rename the copy or make several copies.",
    input: {
      comp: compRef,
      layer: layerRef,
      effect: effectRef,
      newName: z.string().optional().describe("Name for the copy (numbered when count > 1)."),
      count: z.number().int().optional().describe("Number of copies (default 1, max 50)."),
    },
  },
  {
    name: "copy_effects",
    title: "Copy effects between layers",
    description:
      "Copy all (or selected) effects from one layer to other layers, recreating each effect by matchName and copying param values, " +
      "keyframes (with interpolation/ease) and expressions. Source may be in another comp ('fromComp'). replace=true first removes " +
      "the targets' existing effects. Curves/gradient-type custom values cannot be copied by script and are listed as skipped.",
    input: {
      comp: compRef,
      fromLayer: layerRef.describe("Source layer (in 'fromComp' if given, else in 'comp')."),
      toLayers: layersRef.describe("Target layers in 'comp': array of refs, 'selected' or 'all'."),
      fromComp: z.union([z.string(), z.number()]).optional().describe("Comp of the source layer (default: same as 'comp')."),
      effects: z.union([z.array(effectRef), z.literal("all")]).optional().describe("Effects to copy (default all)."),
      keyframes: z.boolean().optional().describe("Copy keyframes (default true); false copies the value at the first key."),
      expressions: z.boolean().optional().describe("Copy expressions (default true)."),
      replace: z.boolean().optional().describe("Remove the targets' existing effects first (default false)."),
    },
  },
  {
    name: "list_presets",
    title: "List animation presets",
    description:
      "Scan After Effects' built-in Presets folder and the user's 'User Presets' folder for .ffx animation presets, grouped by " +
      "category folder (user presets are prefixed 'user:'). Filter with 'search' (matches folder/name) or 'category' (folder prefix, " +
      "e.g. 'Text/Animate In'). Pass '<category>/<name>' to apply_preset.",
    input: {
      search: z.string().optional().describe("Case-insensitive text to find in 'category/name'."),
      category: z.string().optional().describe("Folder prefix, e.g. 'Text', 'Transitions - Wipes', 'Backgrounds'."),
      source: z.enum(["all", "builtin", "user"]).optional().describe("Which folders to scan (default all)."),
      limit: z.number().int().optional().describe("Max presets returned (default 400)."),
    },
    readOnly: true,
  },
  {
    name: "apply_preset",
    title: "Apply animation preset",
    description:
      "Apply an animation preset (.ffx) to layer(s). 'preset' is an absolute .ffx path, a '<category>/<name>' path from " +
      "list_presets (e.g. 'Text/Animate In/Fade Up Characters'), or a unique preset name. Opens the comp in the viewer and selects " +
      "each target layer while applying (AE requires this), then restores the previous selection. Returns the effects added.",
    input: {
      comp: compRef,
      layers: layersArg,
      preset: z.string().describe("Preset path ('Category/Sub/Name' or absolute .ffx) or unique name."),
    },
    timeoutMs: 120_000,
  },
  {
    name: "apply_quick_effect",
    title: "Apply a quick effect recipe",
    description:
      "One-call looks with sensible defaults, built from built-in effects (by matchName, so it works in any AE language): " +
      "drop_shadow, glow, gaussian_blur, directional_blur, vignette (CC Vignette, Lumetri fallback), color_grade (Lumetri; shortcuts " +
      "exposure/contrast/saturation/temperature/tint), black_and_white, tint, fill_color, stroke_outline (Stroke effect: draws along " +
      "masks), noise_grain (Add Grain, Noise fallback), glitch (Wave Warp + Displacement Map), light_rays (CC Light Rays), " +
      "radial_blur, turbulent_displace, echo, motion_tile, chromatic_aberration (Offset + Set Channels red/cyan split; " +
      "params.amount = pixels). 'params' overrides any param of the recipe's effects by name ('Effect Name/Param' to target one). " +
      "Returns the effects added with their values.",
    input: {
      comp: compRef,
      layers: layersArg,
      recipe: z
        .enum([
          "drop_shadow", "glow", "gaussian_blur", "directional_blur", "vignette", "color_grade", "black_and_white", "tint",
          "fill_color", "stroke_outline", "noise_grain", "glitch", "light_rays", "radial_blur", "turbulent_displace", "echo",
          "motion_tile", "chromatic_aberration",
        ])
        .describe("Recipe name."),
      params: paramMap.optional(),
    },
  },
  {
    name: "create_expression_controls",
    title: "Create expression controls",
    description:
      "Add expression control effects (Slider, Angle, Checkbox, Color, Point, 3D Point, Layer, Dropdown Menu) to a layer - often a " +
      "null used as a rig controller - with names and initial values. Returns each control and a ready expression reference, e.g. " +
      "thisComp.layer(\"Ctrl\").effect(\"Speed\")(1).",
    input: {
      comp: compRef,
      layer: layerRef,
      controls: z
        .array(
          z.object({
            type: z.enum(["slider", "angle", "checkbox", "color", "point", "point3d", "layer", "dropdown"]).describe("Control type."),
            name: z.string().optional().describe("Control (effect) name."),
            value: anyValue.optional().describe(
              "Initial value: number (slider/angle degrees), true/false (checkbox), '#RRGGBB' (color), [x,y] / [x,y,z] (points), " +
                "layer name or index (layer), item label or 1-based index (dropdown)."
            ),
            items: z.array(z.string()).optional().describe("Dropdown items (dropdown only)."),
          })
        )
        .describe("Controls to add, in order."),
    },
  },
  {
    name: "add_layer_style",
    title: "Add layer style",
    description:
      "Add a Photoshop-style layer style (Layer > Layer Styles) to layer(s): drop_shadow, inner_shadow, outer_glow, inner_glow, " +
      "bevel_emboss, satin, color_overlay, gradient_overlay, stroke - then optionally set its params (e.g. {Color:'#ff0000', " +
      "Size: 10, Opacity: 75, Distance: 8}). Uses the menu command, so it opens the comp in the viewer and selects the layer(s) " +
      "temporarily. If the style already exists only the params are set. Stroke here outlines the layer's alpha (no mask needed).",
    input: {
      comp: compRef,
      layers: layersArg,
      style: z
        .enum(["drop_shadow", "inner_shadow", "outer_glow", "inner_glow", "bevel_emboss", "satin", "color_overlay", "gradient_overlay", "stroke"])
        .describe("Layer style."),
      params: paramMap.optional(),
    },
  },
  {
    name: "get_layer_styles",
    title: "Get layer styles",
    description: "List the layer styles active on a layer, with their params and values (includeParams=false for names only).",
    input: {
      comp: compRef,
      layer: layerRef,
      includeParams: z.boolean().optional().describe("Include params (default true)."),
    },
    readOnly: true,
  },
];
