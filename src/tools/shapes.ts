/* shapes module: shape layers, shape contents (paths, fills, strokes, gradients, modifiers), SVG import, masks.
 * ExtendScript handlers: jsx/modules/shapes.jsx */
import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { color, compRef, layerRef, time, timeOptional, vec2 } from "./_shared.js";

const groupPath = z
  .union([z.string(), z.array(z.union([z.string(), z.number()]))])
  .optional()
  .describe(
    "Shape group path inside the layer's Contents: '/'-separated Vector Group names (or 1-based indexes), e.g. 'Logo' or " +
      "'Logo/Circle'. Omit or '' for the Contents root. A leading 'Contents/' is accepted. Use list_shape_contents to see names."
  );

const colorOrNone = z
  .union([color, z.literal(false), z.literal("none")])
  .describe("Color '#RRGGBB' or [r,g,b] (0-1 or 0-255); false or 'none' = no fill/stroke.");

const lineCap = z.enum(["butt", "round", "projecting"]).describe("Stroke line cap.");
const lineJoin = z.enum(["miter", "round", "bevel"]).describe("Stroke line join.");
const fillRule = z.enum(["nonzero", "evenodd"]).describe("Fill rule for overlapping paths / holes (default nonzero).");
const size = z.union([z.number(), vec2]).describe("Size in px: number (square/circle) or [w,h].");

const pathGeometry = {
  vertices: z.array(vec2).optional().describe("Path points [[x,y],...] (type 'path'). Coordinates relative to the group origin."),
  inTangents: z.array(vec2).optional().describe("Incoming bezier handles per vertex, RELATIVE to each vertex. Default all [0,0] (straight lines)."),
  outTangents: z.array(vec2).optional().describe("Outgoing bezier handles per vertex, relative to each vertex. Default all [0,0]."),
  closed: z.boolean().optional().describe("Closed path (default true)."),
};

const shapeSpecShape = {
  type: z.enum(["rect", "ellipse", "star", "polygon", "path"]).describe("Shape kind."),
  groupName: z.string().optional().describe("Name of the new Vector Group (default: the type, made unique, e.g. 'Rect 2')."),
  size: size.optional().describe("rect/ellipse: [w,h] or number px (default 100). star/polygon: diameter when outerRadius is omitted."),
  position: vec2.optional().describe("Center of the shape in layer coordinates relative to the layer origin (stored as the group's Transform Position). Default [0,0]."),
  roundness: z.number().optional().describe("rect: corner radius px. polygon/star: outer roundness %."),
  points: z.number().optional().describe("star/polygon: number of points/sides (default 5 star, 6 polygon)."),
  outerRadius: z.number().optional().describe("star/polygon outer radius px (default size/2 or 50)."),
  innerRadius: z.number().optional().describe("star inner radius px (default outerRadius/2)."),
  rotation: z.number().optional().describe("star/polygon rotation in degrees."),
  innerRoundness: z.number().optional().describe("star inner roundness %."),
  outerRoundness: z.number().optional().describe("star/polygon outer roundness %."),
  ...pathGeometry,
  fill: colorOrNone.optional().describe("Fill color. Default: white when no stroke is given; no fill when only a stroke is given. false/'none' = no fill."),
  fillOpacity: z.number().optional().describe("Fill opacity 0-100."),
  fillRule: fillRule.optional(),
  stroke: colorOrNone.optional().describe("Stroke color (omit for no stroke)."),
  strokeWidth: z.number().optional().describe("Stroke width px (default 2)."),
  strokeOpacity: z.number().optional().describe("Stroke opacity 0-100."),
  lineCap: lineCap.optional(),
  lineJoin: lineJoin.optional(),
  dashes: z.array(z.number()).max(6).optional().describe("Stroke dash pattern [dash, gap, dash, gap, ...] px (max 6 values)."),
  groupRotation: z.number().optional().describe("Rotation of the whole group in degrees (group Transform)."),
  groupOpacity: z.number().optional().describe("Opacity of the whole group 0-100."),
};

const maskGeometry = {
  type: z.enum(["rect", "ellipse", "path"]).optional().describe("Mask shape (default rect, or path when vertices are given)."),
  position: vec2.optional().describe("rect/ellipse center in LAYER pixels (origin = layer top-left). Default: center of the layer."),
  size: size.optional().describe("rect/ellipse [w,h] in layer pixels. Default: full layer size (shape/text layers: their content bounds)."),
  bounds: z.array(z.number()).length(4).optional().describe("Alternative to position/size: [left, top, width, height] in layer pixels."),
  roundness: z.number().optional().describe("rect corner radius px."),
  ...pathGeometry,
};

const maskRef = z
  .union([z.number().int(), z.string()])
  .describe("Mask: 1-based index or mask name (e.g. 'Mask 1').");

const maskModeEnum = z
  .enum(["none", "add", "subtract", "intersect", "lighten", "darken", "difference"])
  .describe("Mask mode.");

const maskProps = {
  mode: maskModeEnum.optional(),
  inverted: z.boolean().optional().describe("Invert the mask."),
  feather: z.union([z.number(), vec2]).optional().describe("Mask feather px: number or [x,y]."),
  opacity: z.number().optional().describe("Mask opacity 0-100."),
  expansion: z.number().optional().describe("Mask expansion px (negative shrinks)."),
  motionBlur: z.enum(["same_as_layer", "on", "off"]).optional().describe("Mask motion blur."),
  featherFalloff: z.enum(["smooth", "linear"]).optional().describe("Feather falloff."),
  color: color.optional().describe("Mask outline color in the UI."),
  locked: z.boolean().optional().describe("Lock the mask."),
  rotoBezier: z.boolean().optional().describe("Use RotoBezier for the path."),
};

export const tools: ToolDef[] = [
  {
    name: "create_shape_layer",
    title: "Create shape layer",
    description:
      "Create a new shape layer in a comp, optionally with shapes added immediately (each shape in its own Vector Group with " +
      "its own fill/stroke, same spec as add_shape). The layer's origin starts at the comp center, so shape positions are " +
      "relative to it. Returns the layer and each shape's groupPath for later edits.",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Layer name (default 'Shape Layer N')."),
      position: z.array(z.number()).min(2).max(3).optional().describe("Layer position in comp pixels (default comp center)."),
      shapes: z.array(z.object(shapeSpecShape)).optional().describe("Shapes to add, e.g. [{type:'rect', size:[200,100], fill:'#ff0000'}]."),
    },
  },
  {
    name: "add_shape",
    title: "Add shape to shape layer",
    description:
      "Add a parametric rectangle, ellipse, star or polygon, or a free-form bezier path, to a shape layer. The shape gets its " +
      "own Vector Group (path + stroke + fill; stroke drawn above fill). Default fill is white unless only a stroke is given. " +
      "Returns groupPath (use with add_fill/add_stroke/add_shape_modifier/set_shape_path) and the AE propertyPath for generic property tools.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath: groupPath.describe("Existing group to add the new shape group INTO (default: Contents root)."),
      ...shapeSpecShape,
    },
  },
  {
    name: "add_shape_group",
    title: "Add empty shape group",
    description:
      "Add an empty Vector Group (for organizing / shared transforms) to a shape layer's Contents or inside another group. " +
      "Then add shapes into it with add_shape groupPath='<name>', and fills/strokes/modifiers that apply to everything inside.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath: groupPath.describe("Parent group (default: Contents root)."),
      name: z.string().optional().describe("Group name (default 'Group', made unique)."),
      position: vec2.optional().describe("Group position (layer coordinates relative to the layer origin)."),
      anchorPoint: vec2.optional().describe("Group anchor point."),
      scale: vec2.optional().describe("Group scale [x,y] %."),
      rotation: z.number().optional().describe("Group rotation degrees."),
      opacity: z.number().optional().describe("Group opacity 0-100."),
    },
  },
  {
    name: "add_fill",
    title: "Add fill",
    description:
      "Add a solid Fill to a shape group (or the Contents root, where it fills every path above it that has no own fill). " +
      "Items are appended at the bottom of the group, so it renders below existing fills/strokes in that group.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath,
      color: color.optional().describe("Fill color (default white)."),
      opacity: z.number().optional().describe("Opacity 0-100."),
      fillRule: fillRule.optional(),
      composite: z.enum(["below", "above"]).optional().describe("Composite: below previous (default) or above previous in the same group."),
      name: z.string().optional().describe("Name for the fill item."),
    },
  },
  {
    name: "add_stroke",
    title: "Add stroke",
    description: "Add a Stroke to a shape group (or Contents root): color, width, opacity, line cap/join, miter limit and dashes.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath,
      color: color.optional().describe("Stroke color (default white)."),
      width: z.number().optional().describe("Stroke width px (default 2)."),
      opacity: z.number().optional().describe("Opacity 0-100."),
      lineCap: lineCap.optional(),
      lineJoin: lineJoin.optional(),
      miterLimit: z.number().optional().describe("Miter limit (default 4)."),
      dashes: z.array(z.number()).max(6).optional().describe("Dash pattern [dash, gap, dash, gap, ...] in px (max 6 values)."),
      dashOffset: z.number().optional().describe("Dash offset px (only with dashes)."),
      composite: z.enum(["below", "above"]).optional().describe("Composite order in the group."),
      name: z.string().optional().describe("Name for the stroke item."),
    },
  },
  {
    name: "add_gradient_fill",
    title: "Add gradient fill / stroke",
    description:
      "Add a Gradient Fill (or Gradient Stroke with asStroke=true) to a shape group: linear/radial type, start/end points, " +
      "highlight, opacity. LIMITATION: After Effects scripting cannot set gradient color stops (the Colors property is not " +
      "scriptable and rejects expressions), so the gradient keeps AE's default white-to-black ramp; 'colors' is accepted but " +
      "reported as not applied (colorsApplied=false). Edit colors in the AE UI, or use add_fill for a solid color.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath,
      type: z.enum(["linear", "radial"]).optional().describe("Gradient type (default linear)."),
      startPoint: vec2.optional().describe("Start point in group coordinates (default [0,0])."),
      endPoint: vec2.optional().describe("End point in group coordinates (default [100,0])."),
      colors: z
        .array(z.object({ offset: z.number().describe("0-1 position"), color }))
        .optional()
        .describe("Desired color stops (NOT applied: AE scripting limitation, see description)."),
      highlightLength: z.number().optional().describe("Radial highlight length %."),
      highlightAngle: z.number().optional().describe("Radial highlight angle degrees."),
      opacity: z.number().optional().describe("Opacity 0-100."),
      fillRule: fillRule.optional(),
      asStroke: z.boolean().optional().describe("Create a Gradient Stroke instead of a Gradient Fill."),
      width: z.number().optional().describe("Gradient stroke width px (asStroke only)."),
      lineCap: lineCap.optional(),
      lineJoin: lineJoin.optional(),
      name: z.string().optional().describe("Name for the item."),
    },
  },
  {
    name: "add_shape_modifier",
    title: "Add shape modifier",
    description:
      "Add a path operator to a shape group (or the Contents root, affecting all paths above it): trim_paths (start,end %, offset deg, " +
      "trimMultiple), repeater (copies, offset, position, scale, rotation, anchorPoint, startOpacity, endOpacity, composite), " +
      "offset_paths (amount, lineJoin, miterLimit, copies, copyOffset), round_corners (radius), merge_paths (mode), " +
      "wiggle_paths (size, detail, points, wigglesPerSecond, correlation, temporalPhase, spatialPhase, randomSeed), " +
      "zig_zag (size, ridgesPerSegment, points), twist (angle, center), pucker_bloat (amount, -100..100). " +
      "Only the arguments that apply to the chosen type are used. 'properties' sets any other sub-property by name/matchName.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath,
      type: z
        .enum(["trim_paths", "repeater", "offset_paths", "round_corners", "merge_paths", "wiggle_paths", "zig_zag", "twist", "pucker_bloat"])
        .describe("Modifier kind."),
      name: z.string().optional().describe("Name for the modifier item."),
      start: z.number().optional().describe("trim_paths start %."),
      end: z.number().optional().describe("trim_paths end %."),
      offset: z.number().optional().describe("trim_paths: offset degrees. repeater: offset (copies)."),
      trimMultiple: z.enum(["simultaneously", "individually"]).optional().describe("trim_paths: how multiple shapes are trimmed."),
      copies: z.number().optional().describe("repeater / offset_paths copies."),
      composite: z.enum(["below", "above"]).optional().describe("repeater composite."),
      position: vec2.optional().describe("repeater transform position offset per copy."),
      anchorPoint: vec2.optional().describe("repeater transform anchor."),
      scale: vec2.optional().describe("repeater transform scale % per copy."),
      rotation: z.number().optional().describe("repeater transform rotation per copy (degrees)."),
      startOpacity: z.number().optional().describe("repeater start opacity %."),
      endOpacity: z.number().optional().describe("repeater end opacity %."),
      amount: z.number().optional().describe("offset_paths amount px / pucker_bloat amount %."),
      lineJoin: lineJoin.optional().describe("offset_paths line join."),
      miterLimit: z.number().optional().describe("offset_paths miter limit."),
      copyOffset: z.number().optional().describe("offset_paths copy offset."),
      radius: z.number().optional().describe("round_corners radius px."),
      mode: z.enum(["merge", "add", "subtract", "intersect", "exclude_intersections"]).optional().describe("merge_paths mode."),
      size: z.number().optional().describe("wiggle_paths / zig_zag size px."),
      detail: z.number().optional().describe("wiggle_paths detail (segments)."),
      ridgesPerSegment: z.number().optional().describe("zig_zag ridges per segment."),
      points: z.enum(["corner", "smooth"]).optional().describe("wiggle_paths / zig_zag point type."),
      wigglesPerSecond: z.number().optional().describe("wiggle_paths wiggles/second."),
      correlation: z.number().optional().describe("wiggle_paths correlation %."),
      temporalPhase: z.number().optional().describe("wiggle_paths temporal phase."),
      spatialPhase: z.number().optional().describe("wiggle_paths spatial phase."),
      randomSeed: z.number().optional().describe("wiggle_paths random seed."),
      angle: z.number().optional().describe("twist angle degrees."),
      center: vec2.optional().describe("twist center."),
      properties: z.record(z.string(), z.any()).optional().describe("Extra sub-properties {name or matchName: value}."),
    },
  },
  {
    name: "list_shape_contents",
    title: "List shape contents",
    description:
      "Tree of a shape layer's Contents (or one group): groups with transform and groupPath, paths (vertex count), rect/ellipse/" +
      "star parameters, fills/strokes (hex color, width, opacity), gradients and modifiers with key values. detail=true adds path vertices.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath: groupPath.describe("Only list this group (default: whole Contents)."),
      depth: z.number().int().optional().describe("Group nesting levels to expand (default 20)."),
      detail: z.boolean().optional().describe("Include path vertices/tangents."),
    },
    readOnly: true,
  },
  {
    name: "set_shape_path",
    title: "Set shape path vertices",
    description:
      "Replace the vertices of a free-form path in a shape group (the first Path item in groupPath, or pathName). With 'time' " +
      "it sets a keyframe (call twice with different times to animate/morph); if the path is already animated it keys at the comp's current time.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath: groupPath.describe("Group containing the path (e.g. 'Path' or 'Logo/Path 1')."),
      pathName: z.union([z.string(), z.number()]).optional().describe("Path item name or index inside the group (default: first Path)."),
      vertices: z.array(vec2).min(1).describe("New points [[x,y],...] relative to the group origin."),
      inTangents: pathGeometry.inTangents,
      outTangents: pathGeometry.outTangents,
      closed: pathGeometry.closed,
      time: timeOptional.describe("Set a keyframe at this time instead of a static value."),
    },
  },
  {
    name: "create_shape_from_svg",
    title: "Create shape from SVG",
    description:
      "Convert SVG into editable shape-layer paths. 'svg' may be a path 'd' string (M L H V C S Q T A Z, absolute and relative; " +
      "arcs are converted to beziers) or a full <svg> snippet: every <path>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, " +
      "<line> is imported (one group per element, subpaths as separate paths in that group), with fill/stroke/stroke-width/" +
      "fill-rule/opacity from attributes or style (inherited from <svg>/<g>) and transform attributes applied. <defs>, <use>, text, " +
      "images and gradients are skipped (gradient fills become gray). Creates a new shape layer unless 'layer' is given. " +
      "By default the artwork is centered on the layer origin (new layer = comp center); center=false keeps SVG coordinates " +
      "(new layer placed at [0,0] so SVG units = comp pixels).",
    input: {
      comp: compRef,
      svg: z.string().describe("SVG path data ('M10 10 L 90 10 ...') or SVG markup ('<svg ...><path d=.../></svg>')."),
      layer: layerRef.optional().describe("Existing shape layer to add to (default: create a new one)."),
      name: z.string().optional().describe("Name of the new layer (default 'SVG Shape')."),
      groupPath: groupPath.describe("Group to add into (existing layer only)."),
      groupName: z.string().optional().describe("Name of the created group (default 'SVG')."),
      scale: z.union([z.number(), vec2]).optional().describe("Scale factor for SVG units (default 1)."),
      fitSize: z.number().optional().describe("Scale uniformly so the longest side of the artwork is this many px (overrides scale)."),
      center: z.boolean().optional().describe("Center the artwork's bounding box on the group origin (default true)."),
      position: vec2.optional().describe("Position of the created group (layer coordinates relative to the layer origin)."),
      fill: colorOrNone.optional().describe("Override fill color for all elements (false/'none' = no fill). Path-data input defaults to white."),
      stroke: colorOrNone.optional().describe("Override stroke color for all elements."),
      strokeWidth: z.number().optional().describe("Override stroke width px."),
      fillRule: fillRule.optional().describe("Override fill rule."),
      currentColor: color.optional().describe("Color used for 'currentColor' (default white), e.g. for icon sets."),
    },
  },
  {
    name: "draw_on_animation",
    title: "Draw-on (trim paths) animation",
    description:
      "Convenience: add (or reuse) a Trim Paths in a shape group / Contents root and keyframe its End from 0 to 100 % over " +
      "'duration' so strokes draw on. property='start' animates Start instead (wipe-off); reverse swaps from/to. Existing keys on that property are replaced.",
    input: {
      comp: compRef,
      layer: layerRef,
      groupPath: groupPath.describe("Group to trim (default Contents root = whole layer)."),
      startTime: timeOptional.describe("When the animation starts (default layer in-point)."),
      duration: time.optional().describe("Animation length (default 1 s)."),
      ease: z.enum(["linear", "easy_ease", "easy_ease_in", "easy_ease_out"]).optional().describe("Easing (default easy_ease)."),
      influence: z.number().optional().describe("Ease influence % (default 33.3; 60-80 = stronger ease)."),
      property: z.enum(["end", "start"]).optional().describe("Trim property to animate (default end)."),
      from: z.number().optional().describe("Start value % (default 0)."),
      to: z.number().optional().describe("End value % (default 100)."),
      reverse: z.boolean().optional().describe("Swap from/to (un-draw)."),
      newTrim: z.boolean().optional().describe("Always add a new Trim Paths instead of reusing an existing one in the group."),
    },
  },
  {
    name: "delete_shape_content",
    title: "Delete shape content item",
    description:
      "Delete one item (group, path, fill, stroke, modifier...) from a shape layer's Contents by path, e.g. 'Rect 1' (a group at " +
      "the root) or 'Logo/Fill 1' (an item inside group Logo). Returns what remains in the parent.",
    input: {
      comp: compRef,
      layer: layerRef,
      path: z.string().describe("Item path: parent group names then the item name/index, '/'-separated."),
    },
    destructive: true,
  },
  {
    name: "add_mask",
    title: "Add mask",
    description:
      "Add a mask to any layer (solid, footage, precomp, shape, text...): rect (optional rounded corners), ellipse (true bezier " +
      "circle) or free path, in LAYER pixel coordinates (origin = layer top-left). Defaults to the full layer bounds. Sets mode " +
      "(default add), feather, opacity, expansion, inverted, motion blur, color and name.",
    input: {
      comp: compRef,
      layer: layerRef,
      ...maskGeometry,
      name: z.string().optional().describe("Mask name (default 'Mask N')."),
      ...maskProps,
    },
  },
  {
    name: "list_masks",
    title: "List masks",
    description: "List a layer's masks: index, name, mode, inverted, feather, opacity, expansion, vertex count, closed, locked, color, motion blur. detail=true adds path vertices.",
    input: {
      comp: compRef,
      layer: layerRef,
      detail: z.boolean().optional().describe("Include mask path vertices/tangents."),
    },
    readOnly: true,
  },
  {
    name: "set_mask_properties",
    title: "Set mask properties",
    description:
      "Change properties of one mask (by index or name): rename, mode, inverted, feather, opacity, expansion, motion blur, feather " +
      "falloff, color, locked, RotoBezier. With 'time', feather/opacity/expansion are keyframed at that time.",
    input: {
      comp: compRef,
      layer: layerRef,
      mask: maskRef,
      newName: z.string().optional().describe("Rename the mask."),
      ...maskProps,
      time: timeOptional.describe("Keyframe feather/opacity/expansion at this time."),
    },
  },
  {
    name: "set_mask_path",
    title: "Set mask path",
    description:
      "Replace a mask's path with a rect/ellipse (position/size or bounds in layer pixels) or explicit vertices. With 'time' it " +
      "sets a Mask Path keyframe (call at two times to animate).",
    input: {
      comp: compRef,
      layer: layerRef,
      mask: maskRef,
      ...maskGeometry,
      time: timeOptional.describe("Set a keyframe at this time."),
      detail: z.boolean().optional().describe("Return the resulting vertices."),
    },
  },
  {
    name: "delete_mask",
    title: "Delete mask",
    description: "Delete one or more masks from a layer (by index/name), or all masks with all=true.",
    input: {
      comp: compRef,
      layer: layerRef,
      mask: z.union([maskRef, z.array(maskRef)]).optional().describe("Mask(s) to delete: index, name, or an array."),
      all: z.boolean().optional().describe("Delete every mask on the layer."),
    },
    destructive: true,
  },
  {
    name: "convert_mask_to_shape",
    title: "Convert mask to shape layer",
    description:
      "Copy mask path(s) of a layer into a NEW shape layer (one group per mask with a fill, mask path keyframes included), " +
      "placed above the source and aligned with it. alignment='copy' (default) copies the source's parent and transform values " +
      "at the current time; 'parent' parents the shape layer to the source so it follows its animation; 'none' leaves the new layer at default transform. " +
      "Mask modes/inversion/feather are not converted (reported as warnings).",
    input: {
      comp: compRef,
      layer: layerRef,
      masks: z.union([maskRef, z.array(maskRef), z.literal("all")]).optional().describe("Masks to convert (default all)."),
      name: z.string().optional().describe("New layer name (default '<source> Mask Shapes')."),
      fill: colorOrNone.optional().describe("Fill color (default white; false/'none' = no fill)."),
      useMaskColors: z.boolean().optional().describe("Fill each shape with its mask's UI color (when fill is not given)."),
      stroke: colorOrNone.optional().describe("Optional stroke color."),
      strokeWidth: z.number().optional().describe("Stroke width px (default 2)."),
      alignment: z.enum(["copy", "parent", "none"]).optional().describe("How to align the new layer with the source (default copy)."),
      removeMasks: z.boolean().optional().describe("Delete the converted masks from the source layer afterwards."),
    },
  },
];
