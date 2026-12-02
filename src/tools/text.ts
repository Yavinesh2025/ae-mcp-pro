/** text tools: text layers, styles, fonts, animators, presets, path/box text, text -> shapes.
 *  ExtendScript handlers: jsx/modules/text.jsx */
import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { color, compRef, layerRef, layersRef, time, timeOptional, anyValue } from "./_shared.js";

const justification = z
  .enum(["left", "center", "right", "justify", "justify_center", "justify_right", "justify_all"])
  .describe("Paragraph alignment. 'justify' = justified with last line left.");

/** Character + paragraph style fields (all optional). */
const textStyle = z
  .object({
    font: z
      .string()
      .optional()
      .describe(
        "Font PostScript name, e.g. 'Montserrat-Bold' or 'Arial-BoldMT'. A family + style like 'Montserrat Bold' is also accepted " +
          "and resolved to the closest installed font (reported in notes); unknown fonts fail with suggestions. Use find_font / list_fonts."
      ),
    fontSize: z.number().positive().optional().describe("Font size in px."),
    fillColor: color.optional().describe("Fill color '#RRGGBB' or [r,g,b]. Turns fill on."),
    strokeColor: color.optional().describe("Stroke color. Turns stroke on."),
    strokeWidth: z.number().min(0).optional().describe("Stroke width in px (> 0 turns stroke on)."),
    applyFill: z.boolean().optional().describe("Fill on/off."),
    applyStroke: z.boolean().optional().describe("Stroke on/off."),
    strokeOverFill: z.boolean().optional().describe("Stroke drawn over fill (true) or under it (false)."),
    tracking: z.number().optional().describe("Tracking in 1/1000 em (e.g. 50 = looser, -20 = tighter)."),
    leading: z.number().optional().describe("Line spacing in px (turns auto leading off)."),
    autoLeading: z.boolean().optional().describe("Auto leading on/off."),
    justification: justification.optional(),
    allCaps: z.boolean().optional().describe("All caps."),
    smallCaps: z.boolean().optional().describe("Small caps."),
    fauxBold: z.boolean().optional().describe("Faux bold."),
    fauxItalic: z.boolean().optional().describe("Faux italic."),
    baselineShift: z.number().optional().describe("Baseline shift in px."),
    horizontalScale: z.number().optional().describe("Horizontal scale as a factor (1 = 100%)."),
    verticalScale: z.number().optional().describe("Vertical scale as a factor (1 = 100%)."),
    superscript: z.boolean().optional(),
    subscript: z.boolean().optional(),
    firstLineIndent: z.number().optional().describe("Paragraph first-line indent (px)."),
    startIndent: z.number().optional().describe("Paragraph left indent (px)."),
    endIndent: z.number().optional().describe("Paragraph right indent (px)."),
    spaceBefore: z.number().optional().describe("Space before paragraph (px)."),
    spaceAfter: z.number().optional().describe("Space after paragraph (px)."),
  })
  .describe("Text style. Only the fields you pass are changed.");

const vec2 = z.array(z.number()).length(2);
const pos = z.array(z.number()).min(2).max(3);

const basedOn = z.enum(["characters", "characters_excluding_spaces", "words", "lines"]);
const selMode = z.enum(["add", "subtract", "intersect", "min", "max", "difference"]);
const ease = z
  .enum(["linear", "easy_ease", "easy_ease_in", "easy_ease_out", "hold"])
  .describe("Keyframe ease. easy_ease_in = slow arrival at the end key, easy_ease_out = slow departure from the first key (AE naming).");

const selector = z
  .object({
    type: z.enum(["range", "wiggly", "expression"]).optional().describe("Selector type (default range)."),
    start: z.number().optional().describe("Range start (percent 0-100, or character index when units='index')."),
    end: z.number().optional().describe("Range end (percent, or index)."),
    offset: z.number().optional().describe("Range offset (percent -100..100, or index)."),
    units: z.enum(["percentage", "index"]).optional().describe("Units for start/end/offset (default percentage)."),
    basedOn: basedOn.optional().describe("What the selector counts: characters (default), characters_excluding_spaces, words, lines."),
    mode: selMode.optional().describe("How this selector combines with the ones above it (default add)."),
    amount: z.number().optional().describe("Selector amount in percent (default 100). For expression selectors use amountExpression."),
    shape: z.enum(["square", "ramp_up", "ramp_down", "triangle", "round", "smooth"]).optional().describe("Range shape (default square)."),
    smoothness: z.number().optional().describe("Smoothness percent (square shape only; 0 = hard steps)."),
    easeHigh: z.number().optional().describe("Ease High percent (-100..100)."),
    easeLow: z.number().optional().describe("Ease Low percent (-100..100)."),
    randomize: z.boolean().optional().describe("Randomize order."),
    seed: z.number().int().optional().describe("Random seed."),
    maxAmount: z.number().optional().describe("Wiggly: max amount %."),
    minAmount: z.number().optional().describe("Wiggly: min amount %."),
    wigglesPerSecond: z.number().optional().describe("Wiggly: wiggles per second."),
    correlation: z.number().optional().describe("Wiggly: correlation % between characters."),
    amountExpression: z
      .string()
      .optional()
      .describe("Expression selector Amount expression, e.g. 'mul(selectorValue, textIndex/textTotal)'. Use mul() for array math."),
  })
  .describe("Selector settings. Values may also be {keys:[{time,value}]} only via the animate option.");

const animateSpec = z.object({
  property: z
    .enum(["offset", "start", "end", "amount", "maxAmount", "minAmount", "wigglesPerSecond", "correlation", "smoothness", "easeHigh", "easeLow"])
    .optional()
    .describe("Selector setting to keyframe (default offset)."),
  from: z.number().describe("Value at startTime."),
  to: z.number().describe("Value at startTime + duration."),
  startTime: timeOptional.describe("When the animation starts (default: layer in point)."),
  duration: time.optional().describe("Animation length (default 1 s)."),
  ease: ease.optional(),
});

const animValue = z
  .union([anyValue, z.object({ keys: z.array(z.object({ time, value: anyValue })) })])
  .describe("Static value, or {keys:[{time, value}]} to keyframe it.");

const textLayer = layerRef.describe("Text layer: 1-based index, name, or {id}.");

export const tools: ToolDef[] = [
  {
    name: "create_text_layer",
    title: "Create text layer",
    description:
      "Create a point text layer with optional style. By default the anchor point is moved to the text's visual center (centerAnchor) " +
      "and the layer is placed at the comp center, so 'position' is where the middle of the text lands. Newlines in text become " +
      "paragraph breaks. Returns the layer, a compact text summary and the text bounds (layer space).",
    input: {
      comp: compRef,
      text: z.string().describe("Text content. '\\n' = new paragraph."),
      position: pos.optional().describe("[x, y] in comp pixels (default comp center)."),
      style: textStyle.optional(),
      centerAnchor: z.boolean().optional().describe("Move anchor to the visual center of the text (default true). false = AE default (baseline)."),
      name: z.string().optional().describe("Layer name (default: the text)."),
    },
  },
  {
    name: "create_paragraph_text",
    title: "Create paragraph (box) text",
    description:
      "Create a paragraph text layer: text wraps inside a box of boxSize [w, h]. The box is centered on the layer origin, so " +
      "'position' (default comp center) is the box center. Same style fields as create_text_layer.",
    input: {
      comp: compRef,
      text: z.string().describe("Text content. '\\n' = new paragraph."),
      boxSize: vec2.describe("[width, height] of the text box in px."),
      position: pos.optional().describe("[x, y] of the box center in comp pixels (default comp center)."),
      style: textStyle.optional(),
      verticalAlignment: z.enum(["top", "center", "bottom", "justify"]).optional().describe("Vertical alignment inside the box (AE 24.6+)."),
      name: z.string().optional().describe("Layer name."),
    },
  },
  {
    name: "set_text_content",
    title: "Set text content",
    description:
      "Change the text of a text layer, keeping its style. With 'time' a Source Text keyframe is set (hold keyframe) at that time. " +
      "If Source Text is already keyframed and no time is given, a keyframe is set at the comp's current time.",
    input: {
      comp: compRef,
      layer: textLayer,
      text: z.string().describe("New text. '\\n' = new paragraph."),
      time: timeOptional.describe("Optional: set as a Source Text keyframe at this time."),
    },
  },
  {
    name: "set_text_style",
    title: "Set text style",
    description:
      "Change style fields (font, size, colors, stroke, tracking, leading, justification, caps, faux bold/italic, indents...) on one or " +
      "more text layers. Optional 'range' {start, end} styles only those characters (0-based, end exclusive; needs AE 24.3+). If Source " +
      "Text is keyframed, every keyframe is updated unless 'time' targets one keyframe.",
    input: {
      comp: compRef,
      layers: layersRef.describe("Text layers to change: array of refs, or 'selected' / 'all' (all must be text layers)."),
      layer: textLayer.optional().describe("Single text layer (alternative to 'layers')."),
      style: textStyle,
      range: z
        .object({
          start: z.number().int().min(0).describe("First character index (0-based)."),
          end: z.number().int().optional().describe("End index, exclusive (default: end of text)."),
        })
        .optional()
        .describe("Style only this character range (AE 24.3+)."),
      time: timeOptional.describe("Optional: write the style into a Source Text keyframe at this time."),
    },
  },
  {
    name: "get_text_info",
    title: "Get text info",
    description:
      "Full information about a text layer: the complete text document (font, size, colors, leading, tracking, box size, paragraph and " +
      "line counts...), bounds (sourceRectAtTime, layer space), Source Text keyframes, all text animators with their properties and " +
      "selectors, path options and more options. styleRuns=true adds per-character style runs (AE 24.3+).",
    input: {
      comp: compRef,
      layer: textLayer,
      time: timeOptional.describe("Time to sample (default comp current time)."),
      styleRuns: z.boolean().optional().describe("Include runs of identical character styles (font/size/colors)."),
    },
    readOnly: true,
  },
  {
    name: "list_fonts",
    title: "List fonts",
    description:
      "List installed fonts (AE 24+) as {family, style, postScriptName}. Filter with 'search' (matches family, style, PostScript or full " +
      "name, case/space-insensitive) or exact 'family'. familiesOnly=true returns one entry per family with its styles. Use postScriptName as style.font.",
    input: {
      search: z.string().optional().describe("Substring filter, e.g. 'mont' or 'bold'."),
      family: z.string().optional().describe("Exact family name, e.g. 'Montserrat'."),
      familiesOnly: z.boolean().optional().describe("Group results by family."),
      limit: z.number().int().positive().optional().describe("Max results (default 100)."),
      offset: z.number().int().min(0).optional().describe("Skip this many results (paging)."),
    },
    readOnly: true,
  },
  {
    name: "find_font",
    title: "Find font",
    description:
      "Find the best installed font for a description like 'Montserrat Bold', 'Arial Italic', 'Roboto' (Regular preferred when no style) " +
      "or a PostScript name. Returns best {family, style, postScriptName, score}, alternatives, found (good match) and exact flags.",
    input: {
      query: z.string().optional().describe("Font description, e.g. 'Montserrat Bold'."),
      family: z.string().optional().describe("Family (alternative to query)."),
      style: z.string().optional().describe("Style, used with family, e.g. 'SemiBold Italic'."),
      limit: z.number().int().positive().optional().describe("Number of candidates returned (default 6)."),
    },
    readOnly: true,
  },
  {
    name: "add_text_animator",
    title: "Add text animator",
    description:
      "Add a text animator (per-character animation) to a text layer. 'properties' maps animator properties to values: position [x,y], " +
      "anchorPoint, scale (number or [x,y] %), rotation, skew, skewAxis, opacity (0-100), fillColor, strokeColor, strokeWidth, tracking, " +
      "blur (number or [x,y]), lineSpacing, characterOffset, fillOpacity, fillHue... Values are applied to the characters chosen by the " +
      "selector (default: one range selector over all text). Each value may be {keys:[{time,value}]}. 'animate' keyframes a selector " +
      "setting from->to (classic reveal: shape ramp_up + offset -100 -> 100). Returns the animator with property paths usable by generic keyframe tools.",
    input: {
      comp: compRef,
      layer: textLayer,
      name: z.string().optional().describe("Animator name (default 'Animator N')."),
      properties: z.record(z.string(), animValue).describe("Animator properties and their values, e.g. {opacity: 0, position: [0, 40]}."),
      selector: selector.optional(),
      animate: z.union([animateSpec, z.array(animateSpec)]).optional().describe("Keyframe selector settings over time."),
    },
  },
  {
    name: "add_wiggly_selector",
    title: "Add wiggly selector",
    description:
      "Add a Wiggly Selector to an existing text animator (default: the last one) so its properties wiggle randomly per character.",
    input: {
      comp: compRef,
      layer: textLayer,
      animator: z.union([z.number().int(), z.string()]).optional().describe("Animator index (1-based) or name. Default: last animator."),
      maxAmount: z.number().optional().describe("Max amount % (default 100)."),
      minAmount: z.number().optional().describe("Min amount % (default -100)."),
      wigglesPerSecond: z.number().optional().describe("Wiggles per second (default 2)."),
      correlation: z.number().optional().describe("Correlation % between characters (default 50; 100 = all move together)."),
      basedOn: basedOn.optional(),
      mode: selMode.optional(),
      temporalPhase: z.number().optional().describe("Temporal phase (degrees)."),
      spatialPhase: z.number().optional().describe("Spatial phase (degrees)."),
      lockDimensions: z.boolean().optional().describe("Wiggle all dimensions by the same amount."),
      seed: z.number().int().optional().describe("Random seed."),
      name: z.string().optional().describe("Selector name."),
    },
  },
  {
    name: "animate_text_preset",
    title: "Animate text with a preset",
    description:
      "One-call text animation built from animators: typewriter, fade_in_by_character, fade_in_by_word, slide_up_by_word, " +
      "scale_in_by_character, tracking_in, blur_in, random_fade, wave (looping expression selector). 'amount' tunes the effect: " +
      "slide distance px (60), start scale % (0), blur px (30), tracking (40), wave amplitude px (20). Returns the created animator(s).",
    input: {
      comp: compRef,
      layer: textLayer,
      preset: z.enum([
        "typewriter",
        "fade_in_by_character",
        "fade_in_by_word",
        "slide_up_by_word",
        "scale_in_by_character",
        "tracking_in",
        "blur_in",
        "random_fade",
        "wave",
      ]),
      startTime: timeOptional.describe("When the animation starts (default: layer in point)."),
      duration: time.optional().describe("Animation length (default 1 s; typewriter 2 s). Ignored by wave."),
      ease: ease.optional().describe("Ease of the reveal keyframes (default linear; tracking_in easy_ease_in)."),
      basedOn: basedOn.optional().describe("Override what is animated (characters / words / lines)."),
      amount: z.number().optional().describe("Preset strength (see description)."),
      frequency: z.number().optional().describe("wave: cycles per second (default 1)."),
      spread: z.number().optional().describe("wave: phase step per character in radians (default 0.5)."),
      seed: z.number().int().optional().describe("random_fade: random seed."),
      replaceExisting: z.boolean().optional().describe("Remove the layer's existing text animators first."),
      name: z.string().optional().describe("Animator name (default 'MCP <preset>')."),
    },
  },
  {
    name: "set_source_text_keyframes",
    title: "Set Source Text keyframes",
    description:
      "Change the text over time: sets Source Text hold keyframes [{time, text, style?}] (e.g. a counter or word swap). Each key keeps " +
      "the style present at that time unless 'style' is given. clearExisting removes old Source Text keyframes first.",
    input: {
      comp: compRef,
      layer: textLayer,
      keys: z
        .array(z.object({ time, text: z.string(), style: textStyle.optional() }))
        .min(1)
        .describe("Keyframes in any order."),
      clearExisting: z.boolean().optional().describe("Delete existing Source Text keyframes first."),
    },
  },
  {
    name: "replace_text",
    title: "Find & replace text",
    description:
      "Find and replace in text layers of one comp (comp given) or every comp in the project (comp omitted). Literal by default; " +
      "regex=true enables JavaScript regex with $1 groups. Updates every Source Text keyframe. dryRun=true only reports matches.",
    input: {
      comp: z.union([z.string(), z.number()]).optional().describe("Comp name/id to search. Omit to search ALL comps in the project."),
      layers: layersRef.describe("Optional: only these layers (comp required)."),
      find: z.string().describe("Text (or regex pattern) to find."),
      replace: z.string().optional().describe("Replacement (default ''). With regex, $1.. refer to groups."),
      regex: z.boolean().optional().describe("Treat 'find' as a regex."),
      caseSensitive: z.boolean().optional().describe("Case-sensitive match (default true)."),
      dryRun: z.boolean().optional().describe("Report what would change without changing anything."),
    },
  },
  {
    name: "text_to_shapes",
    title: "Create shapes from text",
    description:
      "Run AE's 'Create Shapes from Text' on one text layer: opens the comp in the viewer, selects only that layer and runs the menu " +
      "command. Returns the new shape layer(s); the text layer is hidden (or deleted with deleteTextLayer).",
    input: {
      comp: compRef,
      layer: textLayer,
      name: z.string().optional().describe("Name for the new shape layer."),
      deleteTextLayer: z.boolean().optional().describe("Delete the source text layer afterwards (default false: AE just hides it)."),
    },
    destructive: true,
  },
  {
    name: "set_text_path",
    title: "Put text on a path",
    description:
      "Make text follow a mask path of the same layer (Path Options). Either use an existing mask ('mask' index/name), or create one " +
      "with 'shape': circle (radius, center), ellipse (size [w,h]), arc (radius, startAngle/endAngle in degrees, 0 = 12 o'clock, " +
      "clockwise; text sits on top of the arc), line (points [[x,y],[x,y]]) or custom (points + tangents). Coordinates are in layer " +
      "space; center defaults to the anchor point. Created masks use mode None so they don't cut the text. remove=true detaches the path.",
    input: {
      comp: compRef,
      layer: textLayer,
      mask: z.union([z.number().int(), z.string()]).optional().describe("Existing mask index (1-based) or name. Default: last mask."),
      shape: z.enum(["circle", "ellipse", "arc", "line", "custom"]).optional().describe("Create a new mask of this shape."),
      radius: z.number().positive().optional().describe("circle/arc radius in px."),
      size: vec2.optional().describe("ellipse [width, height]."),
      center: vec2.optional().describe("Circle/ellipse center (arc: center of the arc's top) in layer space. Default: anchor point."),
      startAngle: z.number().optional().describe("Degrees, 0 = top, clockwise. circle/ellipse start point (default 270 = left); arc start (default -60)."),
      endAngle: z.number().optional().describe("arc end angle (default 60)."),
      points: z.array(vec2).optional().describe("line/custom vertices in layer space."),
      inTangents: z.array(vec2).optional().describe("custom: in tangents."),
      outTangents: z.array(vec2).optional().describe("custom: out tangents."),
      closed: z.boolean().optional().describe("custom: closed path."),
      maskName: z.string().optional().describe("Name for the created mask."),
      maskModeNone: z.boolean().optional().describe("Set an existing mask's mode to None (default true)."),
      reverse: z.boolean().optional().describe("Reverse path."),
      perpendicular: z.boolean().optional().describe("Characters perpendicular to the path (default true)."),
      forceAlignment: z.boolean().optional().describe("Spread text between first and last margin."),
      firstMargin: z.number().optional().describe("Offset of the text start along the path (px)."),
      lastMargin: z.number().optional().describe("Offset of the text end (px)."),
      remove: z.boolean().optional().describe("Detach text from any path (Path = None)."),
    },
  },
  {
    name: "set_text_box",
    title: "Set / convert text box",
    description:
      "Resize a paragraph text box (boxSize, boxPosition = top-left in layer space), set vertical alignment / auto-fit (AE 24.6+), or " +
      "convert point text <-> paragraph text (mode). AE cannot convert in place, so conversion re-creates the layer and copies style, " +
      "transform, masks, effects, path/more options and animators (Source Text keyframes are not copied); the new layer replaces the " +
      "old one (keepOriginal keeps it hidden).",
    input: {
      comp: compRef,
      layer: textLayer,
      mode: z.enum(["box", "point"]).optional().describe("Target type (default: box if boxSize is given, else the current type)."),
      boxSize: vec2.optional().describe("[width, height] in px."),
      boxPosition: vec2.optional().describe("Top-left of the box in layer space."),
      verticalAlignment: z.enum(["top", "center", "bottom", "justify"]).optional(),
      autoFit: z.enum(["none", "height_cursor", "height_baseline", "height_precise_bounds"]).optional().describe("Box auto-fit height policy."),
      insetSpacing: z.number().optional().describe("Inner padding of the box (px)."),
      keepOriginal: z.boolean().optional().describe("On conversion, keep the original layer (disabled) instead of deleting it."),
    },
    destructive: true,
  },
  {
    name: "remove_text_animator",
    title: "Remove text animator",
    description: "Delete one text animator (by 1-based index or name) or all animators ('all') from a text layer.",
    input: {
      comp: compRef,
      layer: textLayer,
      animator: z.union([z.number().int(), z.string()]).describe("Animator index, name, or 'all'."),
    },
    destructive: true,
  },
  {
    name: "set_text_more_options",
    title: "Text More Options",
    description:
      "Set a text layer's More Options: anchorPointGrouping (character/word/line/all - what each animator transform pivots around), " +
      "groupingAlignment [x%, y%] (e.g. [0,-50] pivots around the vertical center of each character), fillAndStroke order, and " +
      "perCharacter3D (enables per-character 3D, needed for rotationX/Y animators).",
    input: {
      comp: compRef,
      layer: textLayer,
      anchorPointGrouping: z.enum(["character", "word", "line", "all"]).optional(),
      groupingAlignment: vec2.optional().describe("[x, y] in percent of the character/word/line size."),
      fillAndStroke: z.enum(["per_character_palette", "all_fills_over_all_strokes", "all_strokes_over_all_fills"]).optional(),
      perCharacter3D: z.boolean().optional().describe("Enable per-character 3D (also makes the layer 3D)."),
    },
  },
  {
    name: "fit_text_to_width",
    title: "Fit text to size",
    description:
      "Scale the font size so the text's bounds fit 'width' and/or 'height' (px, layer space; scale is ignored). Works on static " +
      "(non-keyframed) text; mixed sizes become one size. Optionally re-centers the anchor point.",
    input: {
      comp: compRef,
      layer: textLayer,
      width: z.number().positive().optional().describe("Target width in px."),
      height: z.number().positive().optional().describe("Target height in px (the smaller fit wins when both are given)."),
      minFontSize: z.number().positive().optional().describe("Lower limit (default 1)."),
      maxFontSize: z.number().positive().optional().describe("Upper limit (default 2000)."),
      centerAnchor: z.boolean().optional().describe("Re-center the anchor point afterwards."),
    },
  },
];
