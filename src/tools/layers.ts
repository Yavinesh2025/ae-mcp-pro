import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { blendMode, color, compRef, itemRef, layerRef, layersRef, time, timeOptional, vec2 } from "./_shared.js";

/** layers tools - see jsx/modules/layers.jsx for the ExtendScript handlers. */

const layerTypes = z.enum(["camera", "light", "text", "shape", "null", "adjustment", "precomp", "solid", "audio", "still", "footage"]);
const transformValue = z.union([z.number(), z.array(z.number()).min(1).max(3)]);
const boundsTime = timeOptional.describe("Comp time at which content bounds and transforms are measured (default: current time).");
const geometryNote =
  "Bounds = axis-aligned box of the layer's content (sourceRectAtTime) after scale/rotation/parenting, in comp pixels. " +
  "Rotated layers are aligned by their rotated bounding box. 3D layers are measured through the active camera and moved " +
  "iteratively (approximate). Animated positions are shifted as a whole (all keyframes). Cameras/lights are not allowed.";

const placement = {
  position: vec2.or(z.array(z.number()).length(3)).optional().describe("Position [x, y] (or [x, y, z]) in comp pixels. Default: comp center."),
  inPoint: timeOptional.describe("Comp time where the layer starts (moves the layer in time). Default 0."),
  index: z.number().int().optional().describe("Layer stack index to place the new layer at (1 = top). Default: top."),
};

export const tools: ToolDef[] = [
  {
    name: "create_solid",
    title: "Create solid layer",
    description:
      "Add a solid-color layer to a composition. Size defaults to the comp size, duration to the comp duration. " +
      "Returns the new layer's description (index, id, transform...). For a full-frame adjustment layer use create_adjustment_layer.",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Layer name (default 'Solid')."),
      color: color.optional().describe("Fill color as '#RRGGBB' or [r,g,b] (default mid grey)."),
      width: z.number().int().optional().describe("Width in px (default comp width)."),
      height: z.number().int().optional().describe("Height in px (default comp height)."),
      duration: timeOptional.describe("Layer duration (default comp duration)."),
      ...placement,
    },
  },
  {
    name: "create_null",
    title: "Create null object",
    description: "Add a null object layer (invisible controller, typically used as a parent). Optionally 3D, positioned and named.",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Layer name (default 'Null')."),
      threeD: z.boolean().optional().describe("Make it a 3D layer."),
      duration: timeOptional.describe("Layer duration (default comp duration)."),
      ...placement,
    },
  },
  {
    name: "create_adjustment_layer",
    title: "Create adjustment layer",
    description:
      "Add a full-comp adjustment layer (a comp-sized solid with the Adjustment switch on). Effects added to it affect all layers below.",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Layer name (default 'Adjustment Layer')."),
      duration: timeOptional.describe("Layer duration (default comp duration)."),
      inPoint: placement.inPoint,
      index: placement.index,
    },
  },
  {
    name: "add_layer_from_item",
    title: "Add item to comp",
    description:
      "Add a project item (imported footage, image, audio, solid or another composition = precomp) to a composition as a new layer.",
    input: {
      comp: compRef,
      item: itemRef,
      time: timeOptional.describe("Start time of the layer in the comp (default 0)."),
      index: placement.index,
      name: z.string().optional().describe("Rename the new layer."),
      position: placement.position,
      duration: timeOptional.describe("Duration for still images (default: AE's still duration)."),
    },
  },
  {
    name: "list_layers",
    title: "List layers",
    description:
      "List the layers of a composition (compact: index, id, name, type, enabled, locked, in/out, parent index, label). " +
      "Filter by type, name substring, selection or enabled state. detail=true returns the full layer description per layer.",
    input: {
      comp: compRef,
      type: z.union([layerTypes, z.array(layerTypes)]).optional().describe("Only these layer types."),
      name: z.string().optional().describe("Case-insensitive substring of the layer name."),
      selectedOnly: z.boolean().optional().describe("Only selected layers."),
      enabledOnly: z.boolean().optional().describe("Only layers with the video (eye) switch on."),
      detail: z.boolean().optional().describe("Full description per layer (transform, blending, matte, source...)."),
      limit: z.number().int().optional().describe("Max layers returned (default 500)."),
    },
    readOnly: true,
  },
  {
    name: "get_layer_info",
    title: "Layer details",
    description:
      "Everything about one layer: switches, timing, parent, blending/matte, transform values at a time (with keyframe counts " +
      "and expressions), effect and mask names, source item, quality, content rectangle (sourceRect) and comp-space bounds (2D layers).",
    input: {
      comp: compRef,
      layer: layerRef,
      time: timeOptional.describe("Time at which values/bounds are read (default current comp time)."),
      allTransform: z.boolean().optional().describe("Include unmodified transform properties too (orientation, X/Y rotation...)."),
    },
    readOnly: true,
  },
  {
    name: "get_layer_bounds",
    title: "Layer bounds",
    description:
      "Measure layers' content rectangle (sourceRectAtTime, layer space) and their comp-space bounding box (left/top/right/bottom/" +
      "center) at a time, plus the union box. Use before positioning/aligning. 2D layers are exact; 3D layers are projected through the camera. " +
      "Read-only (a temporary helper layer may be created and removed for 3D layers).",
    input: {
      comp: compRef,
      layers: layersRef,
      time: boundsTime,
      corners: z.boolean().optional().describe("Also return the 4 transformed corner points."),
    },
    readOnly: true,
  },
  {
    name: "delete_layers",
    title: "Delete layers",
    description: "Delete layers from a composition. Locked layers are refused unless force=true. Returns what was removed.",
    input: {
      comp: compRef,
      layers: layersRef,
      force: z.boolean().optional().describe("Also delete locked layers."),
    },
    destructive: true,
  },
  {
    name: "duplicate_layer",
    title: "Duplicate layer",
    description:
      "Duplicate a layer (with effects, masks, keyframes) one or more times. Copies are placed directly above the original.",
    input: {
      comp: compRef,
      layer: layerRef,
      count: z.number().int().min(1).max(500).optional().describe("Number of copies (default 1)."),
      newName: z.string().optional().describe("Name for the copies. With count>1, ' 1', ' 2'... is appended, or '#' is replaced by the number."),
    },
  },
  {
    name: "rename_layer",
    title: "Rename layer",
    description: "Rename one layer in a composition. Returns the updated layer description (index, id, new name).",
    input: { comp: compRef, layer: layerRef, name: z.string().min(1).describe("New layer name.") },
  },
  {
    name: "move_layer",
    title: "Reorder layer",
    description:
      "Change a layer's position in the layer stack: to an index (1 = top), 'top', 'bottom', or directly before (above) / after (below) another layer.",
    input: {
      comp: compRef,
      layer: layerRef,
      to: z.union([z.number().int(), z.enum(["top", "bottom"])]).optional().describe("Target index (1 = top) or 'top'/'bottom'."),
      before: layerRef.optional().describe("Place directly above this layer."),
      after: layerRef.optional().describe("Place directly below this layer."),
    },
  },
  {
    name: "set_parent",
    title: "Set parent",
    description:
      "Parent layers to another layer (or remove the parent with parent=null). keepTransform=true (default) keeps the layers " +
      "visually in place (AE adjusts their transform values); false keeps the raw values so the layer may jump.",
    input: {
      comp: compRef,
      layers: layersRef,
      parent: layerRef.nullable().optional().describe("Parent layer, or null/omitted to unparent."),
      keepTransform: z.boolean().optional().describe("Keep visual position (default true)."),
    },
  },
  {
    name: "set_layer_switches",
    title: "Layer switches",
    description:
      "Set any layer switches on one or more layers: visibility (enabled), solo, shy, locked, 3D, motion blur, adjustment, guide, " +
      "collapse transformations / continuously rasterize, effects on/off (fx switch), audio, preserve transparency, quality, " +
      "sampling, frame blending and auto-orient. Only the given switches change. Locked layers are unlocked temporarily.",
    input: {
      comp: compRef,
      layers: layersRef,
      enabled: z.boolean().optional().describe("Video (eye) switch."),
      solo: z.boolean().optional(),
      shy: z.boolean().optional(),
      locked: z.boolean().optional(),
      threeD: z.boolean().optional().describe("3D layer switch."),
      motionBlur: z.boolean().optional(),
      adjustmentLayer: z.boolean().optional(),
      guideLayer: z.boolean().optional(),
      collapseTransformation: z.boolean().optional().describe("Collapse transformations (precomps) / continuously rasterize (vectors)."),
      effectsActive: z.boolean().optional().describe("fx switch: effects on/off."),
      audioEnabled: z.boolean().optional().describe("Audio (speaker) switch."),
      preserveTransparency: z.boolean().optional(),
      quality: z.enum(["best", "draft", "wireframe"]).optional(),
      samplingQuality: z.enum(["bilinear", "bicubic"]).optional(),
      frameBlendingType: z.enum(["none", "frame_mix", "pixel_motion"]).optional(),
      autoOrient: z.enum(["off", "along_path", "towards_camera", "characters_toward_camera"]).optional(),
    },
  },
  {
    name: "set_blending_mode",
    title: "Blending mode",
    description: "Set the blending (transfer) mode of layers and/or their Preserve Underlying Transparency switch.",
    input: {
      comp: compRef,
      layers: layersRef,
      mode: blendMode.optional(),
      preserveTransparency: z.boolean().optional().describe("Preserve Underlying Transparency (T switch)."),
    },
  },
  {
    name: "set_track_matte",
    title: "Track matte",
    description:
      "Use another layer as the track matte of a layer (alpha / alpha_inverted / luma / luma_inverted), or remove it (type 'none'). " +
      "Uses AE 2023+ setTrackMatte (any layer can be the matte); on older AE the matte is moved directly above. The matte layer's " +
      "video is switched off unless hideMatte=false.",
    input: {
      comp: compRef,
      layer: layerRef.describe("The layer that receives the matte."),
      matte: layerRef.optional().describe("The layer used as matte (required unless type='none')."),
      type: z.enum(["alpha", "alpha_inverted", "luma", "luma_inverted", "none"]).optional().describe("Matte type (default alpha)."),
      hideMatte: z.boolean().optional().describe("Turn off the matte layer's video switch (default true)."),
    },
  },
  {
    name: "set_layer_timing",
    title: "Layer timing",
    description:
      "Set in point, out point, start time (where the source's frame 0 sits) and/or time stretch (%, 100 = normal, 200 = half speed, " +
      "negative = reversed) of layers. Order applied: stretch, startTime, inPoint, outPoint.",
    input: {
      comp: compRef,
      layers: layersRef,
      inPoint: timeOptional,
      outPoint: timeOptional,
      startTime: timeOptional,
      stretch: z.number().optional().describe("Time stretch in percent."),
    },
  },
  {
    name: "split_layer",
    title: "Split layer",
    description:
      "Split a layer at a time (like Edit > Split Layer): the original ends at the time, a duplicate above it starts there. Returns both parts.",
    input: {
      comp: compRef,
      layer: layerRef,
      time: timeOptional.describe("Split time (default current comp time). Must be inside the layer."),
      newName: z.string().optional().describe("Name for the second part."),
    },
  },
  {
    name: "trim_layers_to_work_area",
    title: "Trim to work area",
    description: "Trim layers' in/out points to the comp work area (intersection). Layers fully outside the work area are skipped.",
    input: { comp: compRef, layers: layersRef },
  },
  {
    name: "shift_layers_in_time",
    title: "Shift layers in time",
    description: "Move layers earlier/later in time by an offset (keyframes move with them). Negative offset = earlier.",
    input: { comp: compRef, layers: layersRef, offset: time.describe("Offset: seconds or '12f' frames (negative = earlier).") },
  },
  {
    name: "reverse_layer_time",
    title: "Time-reverse layer",
    description: "Time-reverse layers (like Layer > Time > Time-Reverse Layer): negates stretch and keeps the same in/out points.",
    input: { comp: compRef, layers: layersRef },
  },
  {
    name: "enable_time_remap",
    title: "Enable time remapping",
    description:
      "Turn time remapping on (or off with enabled=false) for footage/precomp layers. Then animate 'Time Remap' with keyframe tools, or use freeze_frame.",
    input: { comp: compRef, layers: layersRef, enabled: z.boolean().optional().describe("Default true.") },
  },
  {
    name: "freeze_frame",
    title: "Freeze frame",
    description:
      "Freeze a footage/precomp layer on the frame shown at a time: enables time remapping and leaves a single hold keyframe.",
    input: {
      comp: compRef,
      layer: layerRef,
      time: timeOptional.describe("Comp time of the frame to hold (default current time)."),
      extendToCompEnd: z.boolean().optional().describe("Also extend the layer's out point to the end of the comp."),
    },
  },
  {
    name: "set_transform",
    title: "Set transform",
    description:
      "Set transform properties of one or more layers. Give any of anchorPoint, position, scale (number = uniform or [x,y(,z)] %), " +
      "rotation (degrees), opacity (0-100), and for 3D layers orientation [x,y,z], xRotation, yRotation. With 'time' a keyframe is " +
      "set there instead of a static value. relative=true adds to the current values. Separated position dimensions are handled.",
    input: {
      comp: compRef,
      layers: layersRef,
      anchorPoint: transformValue.optional(),
      position: transformValue.optional(),
      scale: transformValue.optional(),
      rotation: z.number().optional().describe("Z rotation in degrees."),
      opacity: z.number().optional().describe("0-100."),
      orientation: z.array(z.number()).length(3).optional().describe("3D only, degrees [x, y, z]."),
      xRotation: z.number().optional().describe("3D only, degrees."),
      yRotation: z.number().optional().describe("3D only, degrees."),
      time: timeOptional.describe("Set a keyframe at this time instead of a static value."),
      relative: z.boolean().optional().describe("Add the values to the current ones."),
    },
  },
  {
    name: "reset_transform",
    title: "Reset transform",
    description:
      "Reset transform properties to defaults (anchor = content center, position = comp center, scale 100, rotation 0, opacity 100), " +
      "removing their keyframes and expressions. Limit with 'properties'.",
    input: {
      comp: compRef,
      layers: layersRef,
      properties: z
        .array(z.enum(["anchorPoint", "position", "scale", "rotation", "opacity", "orientation", "xRotation", "yRotation"]))
        .optional()
        .describe("Only reset these (default all)."),
    },
    destructive: true,
  },
  {
    name: "center_anchor_point",
    title: "Center anchor point",
    description:
      "Move each layer's anchor point to the center of its content (sourceRectAtTime) and compensate position so nothing moves " +
      "visually. Works for text/shape/solid/footage layers. Keyframed anchor points are skipped.",
    input: { comp: compRef, layers: layersRef, time: boundsTime },
  },
  {
    name: "center_layers",
    title: "Center layers in comp",
    description: "Center layers' visible content in the composition, horizontally, vertically or both. " + geometryNote,
    input: {
      comp: compRef,
      layers: layersRef,
      axis: z.enum(["both", "x", "y"]).optional().describe("x = horizontal only, y = vertical only (default both)."),
      time: boundsTime,
    },
  },
  {
    name: "align_layers",
    title: "Align layers",
    description:
      "Align layers like the Align panel: left/right/top/bottom edges or hcenter/vcenter/center, relative to the comp frame, the " +
      "bounding box of the given layers ('selection', default for 2+ layers) or one reference layer. " + geometryNote,
    input: {
      comp: compRef,
      layers: layersRef,
      edge: z.enum(["left", "right", "top", "bottom", "hcenter", "vcenter", "center"]).describe("hcenter = align horizontal centers (same x)."),
      relativeTo: z.enum(["comp", "selection", "layer"]).optional().describe("Default: 'selection' for 2+ layers, else 'comp'."),
      toLayer: layerRef.optional().describe("Reference layer when relativeTo='layer' (it does not move)."),
      time: boundsTime,
    },
  },
  {
    name: "distribute_layers",
    title: "Distribute layers",
    description:
      "Space 3+ layers evenly along an axis, keeping the outermost ones in place: by centers (default) or equal gaps; or with an " +
      "explicit pixel 'spacing' gap starting from the first layer (2+ layers). " + geometryNote,
    input: {
      comp: compRef,
      layers: layersRef,
      axis: z.enum(["horizontal", "vertical"]).optional().describe("Default horizontal."),
      by: z.enum(["center", "gap"]).optional().describe("Equal center distances or equal gaps between boxes (default center)."),
      spacing: z.number().optional().describe("Fixed gap in px between consecutive layers' boxes."),
      time: boundsTime,
    },
  },
  {
    name: "fit_layer_to_comp",
    title: "Fit layer to comp",
    description:
      "Scale layers to the comp size based on their content rectangle: fit (contain), fill (cover), stretch (non-uniform), " +
      "fit_width or fit_height, then center them (center=false to skip).",
    input: {
      comp: compRef,
      layers: layersRef,
      mode: z.enum(["fit", "fill", "stretch", "fit_width", "fit_height"]).optional().describe("Default fit."),
      center: z.boolean().optional().describe("Center in the comp after scaling (default true)."),
      time: boundsTime,
    },
  },
  {
    name: "sequence_layers",
    title: "Sequence layers",
    description:
      "Place layers one after another in time (like Keyframe Assistant > Sequence Layers), in the order given ('selected' = selection order). " +
      "Each layer starts where the previous ends minus 'overlap'.",
    input: {
      comp: compRef,
      layers: layersRef,
      overlap: timeOptional.describe("Overlap between consecutive layers (seconds or '10f'; default 0)."),
      startAt: timeOptional.describe("Start of the first layer (default: its current in point)."),
      reverse: z.boolean().optional().describe("Reverse the order."),
    },
  },
  {
    name: "stagger_layers",
    title: "Stagger layers",
    description: "Offset layers' in points step by step: layer i starts at startAt + i * offset (order as given, 'selected' = selection order).",
    input: {
      comp: compRef,
      layers: layersRef,
      offset: time.describe("Step between layers (seconds or '5f')."),
      startAt: timeOptional.describe("In point of the first layer (default: its current in point)."),
      reverse: z.boolean().optional().describe("Reverse the order."),
    },
  },
  {
    name: "sort_layers",
    title: "Sort layers",
    description:
      "Reorder layers in the stack by name, inPoint, outPoint, startTime, duration, label or type. The sorted layers form a " +
      "contiguous block starting at the topmost one's index. Default: all layers by name.",
    input: {
      comp: compRef,
      layers: layersRef.describe("Layers to sort (default all)."),
      by: z.enum(["name", "inPoint", "outPoint", "startTime", "duration", "label", "type"]).optional(),
      descending: z.boolean().optional(),
    },
  },
  {
    name: "select_layers",
    title: "Select layers",
    description: "Select layers in a composition (other layers are deselected unless deselectOthers=false).",
    input: {
      comp: compRef,
      layers: layersRef,
      deselectOthers: z.boolean().optional().describe("Default true."),
    },
  },
  {
    name: "deselect_all_layers",
    title: "Deselect all layers",
    description: "Deselect every layer in a composition.",
    input: { comp: compRef },
  },
  {
    name: "set_layer_label",
    title: "Layer label color",
    description:
      "Set the label color of layers: 0-16 or a name (none, red, yellow, aqua, pink, lavender, peach, sea_foam, blue, green, " +
      "purple, orange, brown, fuchsia, cyan, sandstone, dark_green).",
    input: {
      comp: compRef,
      layers: layersRef,
      label: z.union([z.number().int().min(0).max(16), z.string()]).describe("Label index 0-16 or color name."),
    },
  },
  {
    name: "set_layer_comment",
    title: "Layer comment",
    description: "Set (or append to) the comment of layers. Useful for notes the AI or user can read back via list_layers detail.",
    input: {
      comp: compRef,
      layers: layersRef,
      comment: z.string().describe("Comment text (empty string clears)."),
      append: z.boolean().optional().describe("Append on a new line instead of replacing."),
    },
  },
  {
    name: "replace_layer_source",
    title: "Replace layer source",
    description:
      "Replace the source of a footage/solid/precomp layer with another project item (like Alt-drag replace), keeping effects, " +
      "masks and keyframes. fixExpressions (default true) updates expressions that referenced the old source name.",
    input: {
      comp: compRef,
      layer: layerRef,
      item: itemRef,
      fixExpressions: z.boolean().optional().describe("Default true."),
    },
  },
];
