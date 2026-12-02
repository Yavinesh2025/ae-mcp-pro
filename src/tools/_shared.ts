/**
 * Shared argument schemas. Every module uses these so references work the same everywhere.
 * They mirror the ExtendScript resolvers in jsx/core/00-core.jsx (AEMCP.getComp / getLayer / getProp / time / color).
 */
import { z } from "zod";

/** Composition: name, "Folder/Comp" path, or numeric item id. Omit for the active comp. */
export const compRef = z
  .union([z.string(), z.number()])
  .optional()
  .describe("Composition name, 'Folder/Name' path, or item id. Omit to use the active composition.");

/** Required composition reference (no default). */
export const compRefRequired = z
  .union([z.string(), z.number()])
  .describe("Composition name, 'Folder/Name' path, or item id.");

/** Project item: name, path, or numeric item id. */
export const itemRef = z
  .union([z.string(), z.number()])
  .describe("Project item name, 'Folder/Name' path, or item id.");

/** Layer: 1-based index, name, or {id}. Omit for the first selected layer. */
export const layerRef = z
  .union([
    z.number().int(),
    z.string(),
    z.object({ id: z.number().int().optional(), index: z.number().int().optional(), name: z.string().optional() }),
  ])
  .describe("Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer.");

export const layerRefOptional = layerRef.optional();

/** Several layers: array of refs, or "selected" / "all". */
export const layersRef = z
  .union([z.array(layerRef), z.enum(["selected", "all"])])
  .optional()
  .describe("Layers: array of layer refs, or 'selected' (default) or 'all'.");

/** Property path on a layer. */
export const propPath = z
  .union([z.string(), z.array(z.union([z.string(), z.number()]))])
  .describe(
    "Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', " +
      "'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', " +
      "'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'."
  );

/** Time in seconds, or "12f" frames, or "HH:MM:SS:FF" timecode. */
export const time = z
  .union([z.number(), z.string()])
  .describe("Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode.");

export const timeOptional = time.optional();

/** Color: '#RRGGBB' or [r,g,b] (0-1 or 0-255). */
export const color = z
  .union([z.string(), z.array(z.number()).min(3).max(4)])
  .describe("Color as '#RRGGBB' or [r,g,b] (0-1 floats or 0-255).");

/** Any property value: number, array, string, boolean or object (text document / shape / marker). */
export const anyValue = z
  .union([z.number(), z.string(), z.boolean(), z.array(z.any()), z.record(z.string(), z.any())])
  .describe(
    "Value: number (1D), array ([x,y] / [x,y,z] / color), '#RRGGBB' for colors, string or {text,...} for Source Text, " +
      "{vertices,inTangents,outTangents,closed} for paths."
  );

export const vec2 = z.array(z.number()).length(2);
export const vec3 = z.array(z.number()).min(2).max(3);

export const blendMode = z
  .string()
  .describe("Blending mode name, e.g. 'NORMAL', 'ADD', 'SCREEN', 'MULTIPLY', 'OVERLAY', 'SOFT_LIGHT', 'COLOR_DODGE'.");

export const easeType = z
  .enum(["linear", "bezier", "hold", "easy_ease", "easy_ease_in", "easy_ease_out", "auto_bezier", "continuous_bezier"])
  .describe("Keyframe interpolation / ease preset.");
