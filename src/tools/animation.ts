import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { anyValue, compRef, easeType, layerRef, layersRef, propPath, time, timeOptional } from "./_shared.js";

/** Common target: comp + layer + property. */
const target = {
  comp: compRef,
  layer: layerRef,
  property: propPath,
};

/** Which keyframes an operation applies to. */
const keySel = z
  .union([
    z.enum(["all", "selected"]),
    z.number().int(),
    z.array(z.number().int()),
    z.object({ start: timeOptional, end: timeOptional }),
    z.object({ times: z.array(time) }),
  ])
  .optional()
  .describe(
    "Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range " +
      "(inclusive, either end optional), or {times:[...]} exact key times."
  );

const speedArg = z
  .union([z.number(), z.array(z.number())])
  .optional();

const easePreset = z
  .enum(["easy_ease", "easy_ease_in", "easy_ease_out", "linear", "bezier", "hold", "auto_bezier", "continuous_bezier"])
  .describe(
    "Ease preset. easy_ease = both sides (F9). easy_ease_in = incoming side only (decelerate INTO the key, AE's Shift+F9). " +
      "easy_ease_out = outgoing side only (accelerate OUT of the key). linear/hold/bezier set interpolation only; " +
      "auto_bezier/continuous_bezier set temporal auto/continuous bezier."
  );

export const tools: ToolDef[] = [
  /* ------------------------------------------------------------ properties */
  {
    name: "get_property",
    title: "Get property",
    description:
      "Read any layer property (transform, effect parameter, mask, shape, text...): value at a time (after expression), " +
      "the pre-expression value when an expression exists, value type, dimensions, keyframe count and key times, expression " +
      "and its error, min/max, dropdown items.",
    input: { ...target, time: timeOptional.describe("Time to read the value at (default: comp's current time).") },
    readOnly: true,
  },
  {
    name: "set_property",
    title: "Set property value",
    description:
      "Set a property's static value. If the property already has keyframes, this fails unless atTime is given; with atTime " +
      "it sets (or adds) a keyframe at that time. Colors accept '#RRGGBB'; scalars fill all dimensions (Scale: 50 -> [50,50]); " +
      "[x,y] on a 3D property keeps z. Source Text accepts a string or {text, fontSize, fillColor, ...}.",
    input: {
      ...target,
      value: anyValue,
      atTime: timeOptional.describe("Set a keyframe at this time instead of a static value."),
    },
  },
  {
    name: "list_properties",
    title: "List properties",
    description:
      "Property tree of a layer (or of a sub-group such as 'Effects/Glow' or 'Contents/Rectangle 1'), with name, matchName, " +
      "path (usable as 'property' in other tools), value type, keyframe count and expression. Use onlyAnimated to find what " +
      "is keyframed/expressioned, onlyModified to find what differs from defaults.",
    input: {
      comp: compRef,
      layer: layerRef,
      path: propPath.optional().describe("Group to start from (default: the whole layer)."),
      depth: z.number().int().min(1).max(12).optional().describe("Levels to expand (default 2; 8 when a filter is used)."),
      includeValues: z.boolean().optional().describe("Include current values (default false)."),
      onlyAnimated: z.boolean().optional().describe("Only properties with keyframes or expressions."),
      onlyModified: z.boolean().optional().describe("Only properties changed from their default."),
    },
    readOnly: true,
  },
  {
    name: "sample_property",
    title: "Sample property over time",
    description:
      "Read a property's value at several times (after expressions unless preExpression=true) to check an animation. " +
      "Give explicit 'times', or startTime/endTime/samples (evenly spaced, default whole comp, 10 samples). Max 500.",
    input: {
      ...target,
      times: z.array(time).optional().describe("Exact times to sample."),
      startTime: timeOptional.describe("Range start (default 0)."),
      endTime: timeOptional.describe("Range end (default comp duration)."),
      samples: z.number().int().min(2).max(500).optional().describe("Number of evenly spaced samples (default 10)."),
      preExpression: z.boolean().optional().describe("Read values before the expression is applied."),
    },
    readOnly: true,
  },

  /* ------------------------------------------------------------ keyframes */
  {
    name: "add_keyframes",
    title: "Add keyframes",
    description:
      "Add (or overwrite) keyframes on any animatable property. Each key: {time, value, interpolation?, easeIn?, easeOut?}. " +
      "easeIn/easeOut = {speed (units/sec, number or per-dimension array), influence (0.1-100 %)}. Returns the property's " +
      "keys and the final indexes of the added keys.",
    input: {
      ...target,
      keys: z
        .array(
          z.object({
            time,
            value: anyValue,
            interpolation: easeType.optional().describe("Interpolation / ease preset for this key."),
            easeIn: z.object({ speed: speedArg, influence: z.number().optional() }).optional().describe("Incoming temporal ease."),
            easeOut: z.object({ speed: speedArg, influence: z.number().optional() }).optional().describe("Outgoing temporal ease."),
          })
        )
        .min(1)
        .describe("Keyframes to set."),
      interpolation: easeType.optional().describe("Preset applied to every new key without its own interpolation."),
    },
  },
  {
    name: "get_keyframes",
    title: "Get keyframes",
    description:
      "List keyframes of a property with time, value, in/out interpolation, temporal ease (speed/influence per dimension), " +
      "temporal continuous/auto-bezier, spatial tangents, spatial continuous/auto-bezier, roving, selected and label.",
    input: { ...target, keys: keySel, limit: z.number().int().optional().describe("Max keys returned (default 200).") },
    readOnly: true,
  },
  {
    name: "update_keyframe",
    title: "Update keyframe",
    description:
      "Change one keyframe (picked by 1-based index or by time): new value, move it to newTime (all ease/tangent attributes " +
      "are preserved; a key already at newTime is replaced), set an interpolation/ease preset, or (de)select it.",
    input: {
      ...target,
      index: z.number().int().optional().describe("1-based keyframe index."),
      time: timeOptional.describe("Pick the keyframe at this time instead of by index."),
      value: anyValue.optional(),
      newTime: timeOptional.describe("Move the key to this time."),
      interpolation: easeType.optional(),
      selected: z.boolean().optional(),
    },
  },
  {
    name: "remove_keyframes",
    title: "Remove keyframes",
    description:
      "Delete keyframes of a property: all (default), by indexes, or by time range. Removing all keys leaves the value at the " +
      "current time as a static value.",
    input: { ...target, keys: keySel },
    destructive: true,
  },
  {
    name: "set_keyframe_interpolation",
    title: "Set keyframe interpolation",
    description:
      "Set temporal interpolation (linear, bezier, hold) of keyframes. outType defaults to inType when only inType is given. " +
      "Some properties (Source Text, checkboxes, dropdowns) only allow hold.",
    input: {
      ...target,
      keys: keySel,
      inType: z.enum(["linear", "bezier", "hold"]).optional(),
      outType: z.enum(["linear", "bezier", "hold"]).optional(),
    },
  },
  {
    name: "set_keyframe_ease",
    title: "Set keyframe ease",
    description:
      "Ease keyframes with a preset (easy_ease, easy_ease_in, easy_ease_out, linear...) or custom temporal ease: " +
      "inInfluence/outInfluence (0.1-100 %, default 33.33) and inSpeed/outSpeed (units per second, default 0; number or " +
      "per-dimension array). Multi-dimensional non-spatial props (Scale) get one ease per dimension; spatial props use one.",
    input: {
      ...target,
      keys: keySel,
      preset: easePreset.optional(),
      inInfluence: z.number().min(0.1).max(100).optional(),
      inSpeed: speedArg.describe("Incoming speed (units/sec)."),
      outInfluence: z.number().min(0.1).max(100).optional(),
      outSpeed: speedArg.describe("Outgoing speed (units/sec)."),
    },
  },
  {
    name: "set_spatial_interpolation",
    title: "Set spatial interpolation",
    description:
      "Spatial (motion path) settings for spatial properties like Position/Anchor Point/effect points: type " +
      "(linear = straight path, bezier, auto_bezier, continuous), continuous/autoBezier flags, custom in/out tangents " +
      "(relative [x,y(,z)]), and roving (smooth speed across keys; not allowed on the first/last key).",
    input: {
      ...target,
      keys: keySel,
      type: z.enum(["linear", "bezier", "auto_bezier", "continuous"]).optional(),
      continuous: z.boolean().optional(),
      autoBezier: z.boolean().optional(),
      inTangent: z.array(z.number()).optional().describe("Incoming spatial tangent, relative to the key."),
      outTangent: z.array(z.number()).optional().describe("Outgoing spatial tangent, relative to the key."),
      roving: z.boolean().optional(),
    },
  },
  {
    name: "shift_keyframes",
    title: "Shift keyframes",
    description: "Move keyframes in time by an offset (seconds, or '12f' / '-12f'), keeping all ease and tangent settings.",
    input: { ...target, keys: keySel, offset: time.describe("Time offset; negative moves earlier.") },
  },
  {
    name: "scale_keyframe_timing",
    title: "Scale keyframe timing",
    description:
      "Stretch or compress keyframe timing around a pivot time (default: first selected key). factor 2 = twice as slow, " +
      "0.5 = twice as fast. Ease speeds are rescaled so the curves keep their shape.",
    input: {
      ...target,
      keys: keySel,
      factor: z.number().positive().describe("Time scale factor."),
      pivot: timeOptional.describe("Time that stays fixed (default: first affected key)."),
    },
  },
  {
    name: "copy_keyframes",
    title: "Copy keyframes",
    description:
      "Copy keyframes (with ease, tangents, roving) from one layer's property to the same property path (or targetProperty) " +
      "on other layers, optionally in another comp. Shift them with timeOffset, or paste so the first copied key lands at pasteAt. " +
      "replace=true clears the target's keys first.",
    input: {
      ...target,
      keys: keySel,
      targetLayers: layersRef.describe("Layers to paste onto (array of refs, or 'selected'/'all')."),
      targetComp: compRef.describe("Comp of the target layers (default: same comp)."),
      targetProperty: propPath.optional().describe("Target property path (default: same as 'property')."),
      timeOffset: timeOptional.describe("Shift pasted keys by this much."),
      pasteAt: timeOptional.describe("Place the first copied key at this time (overrides timeOffset)."),
      replace: z.boolean().optional().describe("Remove the target's existing keys first."),
      copyExpression: z.boolean().optional().describe("Also copy the source expression."),
    },
  },
  {
    name: "animate_property",
    title: "Animate property",
    description:
      "One-call animation: keys from 'from' (default: current value at startTime) to 'to' between startTime (default current " +
      "time) and endTime (or startTime + duration, default 1 s), with an ease preset (default easy_ease).",
    input: {
      ...target,
      from: anyValue.optional().describe("Start value (default: the value at startTime)."),
      to: anyValue.describe("End value."),
      startTime: timeOptional,
      endTime: timeOptional,
      duration: z.number().optional().describe("Seconds, used when endTime is omitted (default 1)."),
      ease: easeType.optional().describe("Ease preset for both keys (default easy_ease)."),
    },
  },
  {
    name: "quick_animate",
    title: "Quick animation presets",
    description:
      "Apply a ready-made animation to one or more layers. Presets: fade_in, fade_out, scale_pop (0 -> overshoot -> current " +
      "scale), slide_in (comes FROM 'direction'), slide_out (leaves TOWARD 'direction'), spin (turns x 360 deg), bounce " +
      "(drops in from above 'distance' px with decaying bounces), wiggle_position (wiggle expression), pulse (scale up/down, " +
      "looped by default). Start defaults to the layer in-point (out-point minus duration for *_out presets). Keys respect " +
      "separated position dimensions. Returns what was created per layer.",
    input: {
      comp: compRef,
      layers: layersRef,
      layer: layerRef.optional().describe("Single layer (alternative to 'layers')."),
      preset: z.enum(["fade_in", "fade_out", "scale_pop", "slide_in", "slide_out", "spin", "bounce", "wiggle_position", "pulse"]),
      duration: z.number().optional().describe("Seconds (default 0.5; spin/bounce 1; pulse 0.6)."),
      start: timeOptional.describe("Start time of the animation."),
      stagger: z.number().optional().describe("Seconds added to the start of each successive layer."),
      ease: easeType.optional().describe("Override the preset's ease."),
      direction: z.enum(["left", "right", "up", "down"]).optional().describe("slide_in/slide_out direction (default left)."),
      distance: z.number().optional().describe("Pixels for slide (default comp width/height) or bounce height (default 300)."),
      amount: z.number().optional().describe("scale_pop/pulse overshoot % (default 10); wiggle amplitude px (default 30)."),
      frequency: z.number().optional().describe("wiggle_position frequency per second (default 2)."),
      turns: z.number().optional().describe("spin: number of turns, negative = counter-clockwise (default 1)."),
      loop: z.boolean().optional().describe("pulse: add loopOut('cycle') (default true)."),
    },
  },

  /* ------------------------------------------------------------ expressions */
  {
    name: "set_expression",
    title: "Set expression",
    description:
      "Set an expression on any property. Returns expressionError when AE reports one (the expression is evaluated right away), " +
      "and the resulting value.",
    input: {
      ...target,
      expression: z.string().describe("Expression source (AE JavaScript engine)."),
      enabled: z.boolean().optional().describe("Enable it (default true)."),
    },
  },
  {
    name: "remove_expression",
    title: "Remove expression",
    description: "Remove the expression from a property, or every expression on the layer with all=true.",
    input: {
      comp: compRef,
      layer: layerRef,
      property: propPath.optional(),
      all: z.boolean().optional().describe("Remove all expressions on the layer."),
    },
    destructive: true,
  },
  {
    name: "enable_expression",
    title: "Enable/disable expression",
    description: "Enable or disable a property's expression without deleting it. Omit 'enabled' to toggle.",
    input: { ...target, enabled: z.boolean().optional() },
  },
  {
    name: "get_expressions",
    title: "Get expressions",
    description:
      "List every expression in a comp (or on given layers) with layer, property path, enabled state and the error AE reports. " +
      "onlyErrors=true to find broken expressions.",
    input: {
      comp: compRef,
      layers: layersRef.describe("Layers to scan (default: all layers in the comp)."),
      layer: layerRef.optional().describe("Single layer to scan."),
      onlyErrors: z.boolean().optional(),
    },
    readOnly: true,
  },
  {
    name: "set_expressions_bulk",
    title: "Set expression on many layers",
    description:
      "Put the same expression on the same property path across many layers. Per-layer results include expression errors; " +
      "one failing layer does not stop the rest.",
    input: {
      comp: compRef,
      layers: layersRef,
      property: propPath,
      expression: z.string(),
      enabled: z.boolean().optional(),
    },
  },
  {
    name: "add_wiggle",
    title: "Add wiggle",
    description:
      "Add a wiggle expression to a property. axes limits it to some dimensions ('x', 'y', 'xy', 'z'; default all). " +
      "Optional octaves/ampMult, a seed for a different random pattern, and a startTime/endTime window.",
    input: {
      ...target,
      frequency: z.number().optional().describe("Wiggles per second (default 2)."),
      amplitude: z.number().optional().describe("Max deviation in property units (default 20)."),
      axes: z.string().optional().describe("'all' (default) or letters x/y/z, e.g. 'x'."),
      octaves: z.number().optional(),
      ampMult: z.number().optional(),
      seed: z.number().optional().describe("seedRandom seed."),
      startTime: timeOptional.describe("Only wiggle after this time."),
      endTime: timeOptional.describe("Only wiggle before this time."),
    },
  },
  {
    name: "add_loop",
    title: "Add loop expression",
    description:
      "Loop a property's keyframes with loopOut/loopIn: type cycle (default), pingpong, offset, continue. direction out " +
      "(after the last key, default), in (before the first), in_out (both). numKeyframes limits the loop to the last/first N " +
      "keys (0 = all); duration uses loopOutDuration/loopInDuration instead.",
    input: {
      ...target,
      type: z.enum(["cycle", "pingpong", "offset", "continue"]).optional(),
      direction: z.enum(["out", "in", "in_out"]).optional(),
      numKeyframes: z.number().int().min(0).optional(),
      duration: timeOptional.describe("Loop this many seconds instead of keyframes."),
    },
  },
  {
    name: "link_properties",
    title: "Link properties (pick-whip)",
    description:
      "Make the target property follow a source property with a pick-whip style expression " +
      "(thisComp.layer(\"X\").transform.position, .effect(\"Glow\")(...), ...), optionally from another comp, times a " +
      "multiplier plus an offset. 1D sources feeding a multi-dimensional target fill every dimension; pick one source " +
      "component with sourceDimension.",
    input: {
      ...target,
      sourceLayer: layerRef.describe("Layer to follow."),
      sourceProperty: propPath.optional().describe("Source property path (default: same as 'property')."),
      sourceComp: compRef.describe("Comp of the source layer (default: same comp)."),
      sourceDimension: z.number().int().min(0).optional().describe("Use only this component of the source (0 = x)."),
      multiplier: z.number().optional(),
      offset: z.union([z.number(), z.array(z.number())]).optional(),
    },
  },
  {
    name: "convert_expression_to_keyframes",
    title: "Bake expression to keyframes",
    description:
      "Bake a property's expression into keyframes: samples the expression result every stepFrames frames (default 1) over " +
      "startTime..endTime (default the layer's visible range), replaces existing keys with them and removes the expression.",
    input: {
      ...target,
      startTime: timeOptional,
      endTime: timeOptional,
      stepFrames: z.number().positive().optional().describe("Sample every N frames (default 1)."),
      interpolation: easeType.optional().describe("Interpolation for the baked keys (default AE's, usually linear)."),
    },
    destructive: true,
  },
  {
    name: "separate_dimensions",
    title: "Separate dimensions",
    description:
      "Separate Position into X/Y(/Z) Position (separated=true, default) or join them back (false). Keyframes are converted " +
      "by AE. After separating, animate 'X Position' / 'Y Position'.",
    input: {
      comp: compRef,
      layer: layerRef,
      property: propPath.optional().describe("Default 'Position'."),
      separated: z.boolean().optional(),
    },
  },
];
