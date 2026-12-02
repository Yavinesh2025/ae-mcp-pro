import { z } from "zod";
import type { ToolDef } from "../registry.js";
import { color, compRef, layerRef, layersRef, time, timeOptional, vec3 } from "./_shared.js";

/** scene tools - 3D cameras/lights/materials, markers, audio and time. Handlers: jsx/modules/scene.jsx. */

const camLayer = layerRef.optional().describe("Camera layer (index, name or {id}). Omit = the comp's active camera.");
const optTime = timeOptional.describe(
  "Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated)."
);
const extraOptions = z
  .record(z.string(), z.any())
  .optional()
  .describe("Any other option by display name or matchName, e.g. {'Iris Rotation': 30} or {'ADBE Light Intensity': 80}.");
const lensPreset = z
  .union([z.number(), z.string()])
  .optional()
  .describe("Lens focal length in mm (presets 15, 20, 24, 28, 35, 50, 80, 135, 200 or any number; '35mm' also works). Zoom = compWidth * mm / 36 (36 mm film). Default 50.");

const cameraOptionFields = {
  zoom: z.number().optional().describe("Zoom in pixels (overrides focalLength)."),
  focalLength: lensPreset,
  depthOfField: z.boolean().optional().describe("Depth of field on/off."),
  focusDistance: z.number().optional().describe("Focus distance in pixels."),
  aperture: z.number().optional().describe("Aperture in pixels (bigger = shallower focus)."),
  blurLevel: z.number().optional().describe("Blur level in % (100 = natural)."),
  focusAreaWidth: z.number().optional().describe("Focus area width (Advanced 3D renderer)."),
  nearFarBlurLevel: z.array(z.number()).length(2).optional().describe("[near, far] blur level % (Advanced 3D)."),
  irisShape: z
    .union([z.number(), z.string()])
    .optional()
    .describe("Iris shape: 'Fast Rectangle', 'Triangle', 'Square', 'Pentagon', 'Hexagon', 'Heptagon', 'Octagon', 'Nonagon', 'Decagon' (or 1-9)."),
  irisRotation: z.number().optional().describe("Iris rotation in degrees."),
  irisRoundness: z.number().optional().describe("Iris roundness %."),
  irisAspectRatio: z.number().optional().describe("Iris aspect ratio."),
  irisDiffractionFringe: z.number().optional().describe("Iris diffraction fringe."),
  highlightGain: z.number().optional().describe("Bokeh highlight gain."),
  highlightThreshold: z.number().optional().describe("Bokeh highlight threshold (0-1)."),
  highlightSaturation: z.number().optional().describe("Bokeh highlight saturation."),
};

const lightOptionFields = {
  color: color.optional().describe("Light color '#RRGGBB' or [r,g,b]."),
  intensity: z.number().optional().describe("Intensity % (100 = default, can exceed 100 or be negative to subtract light)."),
  coneAngle: z.number().optional().describe("Spot cone angle in degrees (spot lights)."),
  coneFeather: z.number().optional().describe("Spot cone feather % (spot lights)."),
  falloff: z
    .union([z.number(), z.enum(["None", "Smooth", "Inverse Square Clamped"])])
    .optional()
    .describe("Falloff type: 'None', 'Smooth' or 'Inverse Square Clamped' (or 1-3)."),
  radius: z.number().optional().describe("Falloff radius in px (falloff Smooth / Inverse Square Clamped)."),
  falloffDistance: z.number().optional().describe("Falloff distance in px (Smooth falloff)."),
  castsShadows: z.boolean().optional().describe("Light casts shadows (layers also need Casts Shadows on)."),
  shadowDarkness: z.number().optional().describe("Shadow darkness %."),
  shadowDiffusion: z.number().optional().describe("Shadow diffusion in px (soft shadows)."),
  backgroundVisible: z.boolean().optional().describe("Environment light: show the environment as background."),
  backgroundOpacity: z.number().optional().describe("Environment light: background opacity %."),
  backgroundBlur: z.number().optional().describe("Environment light: background blur %."),
  options: extraOptions,
};

const markerFields = {
  comment: z.string().optional().describe("Marker comment text."),
  duration: z.number().optional().describe("Marker duration in seconds (0 = single-frame marker)."),
  chapter: z.string().optional().describe("Chapter name (for exported video)."),
  url: z.string().optional().describe("Web link URL."),
  frameTarget: z.string().optional().describe("Web link frame target."),
  cuePointName: z.string().optional().describe("Flash/cue point name."),
  label: z.number().int().min(0).max(16).optional().describe("Marker color label index 0-16 (0 = none, 1 = red, 2 = yellow, 9 = green ...)."),
  protectedRegion: z.boolean().optional().describe("Protected region (composition markers with duration; keeps timing when the comp is stretched in Essential Graphics)."),
  params: z.record(z.string(), z.string()).optional().describe("Custom key/value parameters stored on the marker."),
};

const bulkMarker = z.object({ time, ...markerFields });

export const tools: ToolDef[] = [
  /* ---------------- cameras ---------------- */
  {
    name: "create_camera",
    title: "Create camera",
    description:
      "Add a camera to a composition. Pick a lens by focal length (presets 15/20/24/28/35/50/80/135/200 mm, zoom computed " +
      "from the comp width and 36 mm film) or give zoom in pixels. Default: 50 mm two-node camera at [w/2, h/2, -zoom] " +
      "looking at the comp center (same framing as no camera). oneNode=true makes a one-node (free) camera that is aimed by " +
      "Orientation/Rotation instead of a point of interest. Optional depth-of-field settings. Returns the camera with its options.",
    input: {
      comp: compRef,
      name: z.string().optional().describe("Layer name (default 'Camera')."),
      preset: lensPreset,
      zoom: z.number().optional().describe("Zoom in pixels (overrides preset)."),
      oneNode: z.boolean().optional().describe("One-node camera (no point of interest). Default false = two-node."),
      position: vec3.optional().describe("Camera position [x,y,z] in comp pixels. Default [w/2, h/2, -zoom]."),
      pointOfInterest: vec3.optional().describe("Point of interest [x,y,z] (two-node only). Default comp center [w/2, h/2, 0]."),
      depthOfField: z.boolean().optional().describe("Enable depth of field (focus distance defaults to the zoom distance)."),
      focusDistance: z.number().optional().describe("Focus distance in pixels."),
      aperture: z.number().optional().describe("Aperture in pixels."),
      blurLevel: z.number().optional().describe("Blur level % (default 100)."),
    },
  },
  {
    name: "set_camera_options",
    title: "Set camera options",
    description:
      "Change a camera's Camera Options (zoom or focal length, depth of field, focus distance, aperture, blur level, iris " +
      "shape/rotation/roundness, bokeh highlight...), statically or as keyframes at 'time'. cameraType switches one-node/two-node. " +
      "Returns all camera options after the change; options that do not exist for the current renderer are listed in 'skipped'.",
    input: {
      comp: compRef,
      camera: camLayer,
      ...cameraOptionFields,
      cameraType: z.enum(["one-node", "two-node"]).optional().describe("Switch between one-node and two-node camera."),
      options: extraOptions,
      time: optTime,
    },
  },
  /* ---------------- lights ---------------- */
  {
    name: "create_light",
    title: "Create light",
    description:
      "Add a light: type 'point' (default), 'spot', 'parallel', 'ambient' or 'environment' (environment needs AE 24.1+ and " +
      "the Advanced 3D renderer). Sets color, intensity, cone, falloff and shadow options in one call. Spot/parallel lights aim " +
      "at pointOfInterest (default comp center). Default position: up-left in front of the comp. Layers need to be 3D to be lit.",
    input: {
      comp: compRef,
      type: z.enum(["point", "spot", "parallel", "ambient", "environment"]).optional().describe("Light type (default 'point')."),
      name: z.string().optional().describe("Layer name (default 'Light')."),
      position: vec3.optional().describe("Light position [x,y,z]."),
      pointOfInterest: vec3.optional().describe("Point of interest [x,y,z] for spot/parallel lights."),
      ...lightOptionFields,
    },
  },
  {
    name: "set_light_options",
    title: "Set light options",
    description:
      "Change any light option (type, color, intensity, cone angle/feather, falloff, radius, shadows, environment background) " +
      "and optionally its position / point of interest, statically or as keyframes at 'time'. Returns the light's options.",
    input: {
      comp: compRef,
      light: layerRef.describe("Light layer (index, name or {id})."),
      type: z.enum(["point", "spot", "parallel", "ambient", "environment"]).optional().describe("Change the light type."),
      position: vec3.optional().describe("Light position [x,y,z]."),
      pointOfInterest: vec3.optional().describe("Point of interest [x,y,z]."),
      ...lightOptionFields,
      time: optTime,
    },
  },
  /* ---------------- materials ---------------- */
  {
    name: "set_material_options",
    title: "Set 3D material options",
    description:
      "Set Material Options on one or more layers: casts shadows (off/on/only), accepts shadows/lights, light transmission, " +
      "ambient, diffuse, specular intensity/shininess, metal, and the Advanced 3D / Cinema 4D reflection and transparency options. " +
      "Layers that are not 3D are made 3D first (make3D=false to skip them). Values are percentages unless noted.",
    input: {
      comp: compRef,
      layers: layersRef,
      make3D: z.boolean().optional().describe("Turn on the 3D switch for 2D layers (default true)."),
      castsShadows: z.union([z.enum(["off", "on", "only"]), z.boolean()]).optional().describe("Casts Shadows: 'off', 'on' or 'only' (only the shadow renders)."),
      acceptsShadows: z.union([z.enum(["off", "on", "only"]), z.boolean()]).optional().describe("Accepts Shadows: on/off ('only' with Advanced 3D)."),
      acceptsLights: z.boolean().optional().describe("Accepts Lights."),
      lightTransmission: z.number().optional().describe("Light transmission %."),
      shadowColor: color.optional().describe("Shadow color (Advanced 3D)."),
      appearsInReflections: z.boolean().optional().describe("Appears in reflections."),
      ambient: z.number().optional().describe("Ambient %."),
      diffuse: z.number().optional().describe("Diffuse %."),
      specularIntensity: z.number().optional().describe("Specular intensity %."),
      shininess: z.number().optional().describe("Specular shininess %."),
      metal: z.number().optional().describe("Metal %."),
      reflectionIntensity: z.number().optional().describe("Reflection intensity %."),
      reflectionSharpness: z.number().optional().describe("Reflection sharpness %."),
      reflectionRolloff: z.number().optional().describe("Reflection rolloff %."),
      transparency: z.number().optional().describe("Transparency %."),
      transparencyRolloff: z.number().optional().describe("Transparency rolloff %."),
      indexOfRefraction: z.number().optional().describe("Index of refraction (1 = air)."),
      options: extraOptions,
      time: optTime,
    },
  },
  /* ---------------- aiming & rigs ---------------- */
  {
    name: "point_camera_at",
    title: "Point camera/light at",
    description:
      "Aim a camera (or a spot/parallel light) at a layer's world position or at a comp-space point by setting its Point of " +
      "Interest. One-node cameras are converted to two-node. link=true keeps a 'look at' expression so the camera follows the " +
      "target when it moves; otherwise the point of interest is set once (at 'time' as a keyframe if given).",
    input: {
      comp: compRef,
      camera: layerRef.optional().describe("Camera or spot/parallel light layer. Omit = active camera."),
      target: layerRef.optional().describe("Layer to aim at (its anchor point in world space)."),
      point: vec3.optional().describe("Comp-space point [x,y,z] to aim at (instead of target)."),
      link: z.boolean().optional().describe("Keep a live expression link to the target (default false)."),
      time: optTime,
    },
  },
  {
    name: "create_camera_rig",
    title: "Create camera orbit rig",
    description:
      "Create a 3D null 'Camera Control' at the comp center (or 'center') and parent a camera to it, so rotating the null " +
      "orbits the camera around that point, moving it pans and the camera's Z position dollies. Creates a new one-node camera " +
      "at 'distance' (default = zoom) unless 'camera' names an existing camera. Returns both layers.",
    input: {
      comp: compRef,
      camera: layerRef.optional().describe("Existing camera to rig. Omit to create a new one-node camera."),
      name: z.string().optional().describe("Name of the new camera (default 'Rig Camera')."),
      rigName: z.string().optional().describe("Name of the control null (default 'Camera Control')."),
      center: vec3.optional().describe("Orbit center [x,y,z] (default comp center, z=0)."),
      distance: z.number().optional().describe("Camera distance from the center in px (default = zoom)."),
      preset: lensPreset,
      zoom: z.number().optional().describe("Zoom in pixels (overrides preset)."),
    },
  },
  {
    name: "orbit_camera",
    title: "Animate camera orbit",
    description:
      "Animate a camera orbit by keyframing the rig null's rotation: 'degrees' (default 360) over 'duration' (default to comp end) " +
      "from 'startTime' (default 0) around axis 'y' (default), 'x' or 'z'. Uses the camera's parent null if it has one, otherwise " +
      "builds a rig (create_camera_rig) around the camera's point of interest; with no camera in the comp it creates rig + camera.",
    input: {
      comp: compRef,
      rig: layerRef.optional().describe("Rig null (or camera) to animate."),
      camera: layerRef.optional().describe("Camera to orbit (default: first camera in the comp, or a new one)."),
      degrees: z.number().optional().describe("Orbit angle in degrees (default 360; negative = other direction)."),
      duration: timeOptional.describe("Orbit duration (seconds, '90f'...). Default: until the comp end."),
      startTime: timeOptional.describe("Start time (default 0)."),
      axis: z.enum(["x", "y", "z"]).optional().describe("Rotation axis of the null (default 'y' = horizontal orbit)."),
      ease: z.enum(["linear", "ease", "ease_in", "ease_out"]).optional().describe("Keyframe easing (default linear)."),
      loop: z.boolean().optional().describe("Add loopOut('offset') so the orbit continues forever."),
      center: vec3.optional().describe("Orbit center when a rig has to be created."),
      distance: z.number().optional().describe("Camera distance when a new camera has to be created."),
    },
  },
  {
    name: "set_comp_renderer",
    title: "Set 3D renderer",
    description:
      "Set a composition's 3D renderer: 'classic_3d', 'advanced_3d' (AE 24+, needed for environment lights, shadows from " +
      "3D models) or 'cinema_4d' (extrusion / bevel for text and shapes). Omit 'renderer' to just list the current and available renderers.",
    input: {
      comp: compRef,
      renderer: z
        .string()
        .optional()
        .describe("'classic_3d', 'advanced_3d', 'cinema_4d' or a renderer matchName ('ADBE Advanced 3d', 'ADBE Calder', 'ADBE Ernst')."),
    },
  },
  /* ---------------- markers ---------------- */
  {
    name: "add_comp_marker",
    title: "Add composition marker",
    description: "Add a composition marker at 'time' (default current time) with comment, duration, chapter, URL, label color and protected region.",
    input: { comp: compRef, time: timeOptional, ...markerFields },
  },
  {
    name: "add_layer_marker",
    title: "Add layer marker",
    description: "Add a marker to a layer at comp 'time' (default current time) with comment, duration, chapter, URL and label color.",
    input: { comp: compRef, layer: layerRef, time: timeOptional, ...markerFields },
  },
  {
    name: "add_markers_bulk",
    title: "Add many markers",
    description:
      "Add many markers in one call to the composition (default) or to a layer, e.g. from a script, a beat list or subtitles: " +
      "markers = [{time, comment, duration, label, chapter, url, protectedRegion}, ...]. Time per marker in seconds, '12f' or timecode.",
    input: {
      comp: compRef,
      layer: layerRef.optional().describe("Add to this layer instead of the composition."),
      markers: z.array(bulkMarker).min(1).describe("Markers to add."),
    },
  },
  {
    name: "list_markers",
    title: "List markers",
    description:
      "List composition markers and/or every layer's markers in a comp: index, time, frame, comment, duration, label, chapter, url, " +
      "protectedRegion. 'layer' lists one layer only. Read-only.",
    input: {
      comp: compRef,
      scope: z.enum(["all", "comp", "layers"]).optional().describe("Which markers (default 'all')."),
      layer: layerRef.optional().describe("Only this layer's markers."),
      limit: z.number().int().optional().describe("Max markers returned (default 500)."),
    },
    readOnly: true,
  },
  {
    name: "remove_markers",
    title: "Remove markers",
    description:
      "Remove composition markers (or a layer's markers with 'layer'): all=true, or those matching ALL given filters: indices " +
      "(1-based, as in list_markers), timeRange {start,end} (inclusive), commentMatch (case-insensitive substring).",
    input: {
      comp: compRef,
      layer: layerRef.optional().describe("Remove from this layer instead of the composition."),
      all: z.boolean().optional().describe("Remove every marker."),
      indices: z.array(z.number().int()).optional().describe("1-based marker indices."),
      timeRange: z.object({ start: timeOptional, end: timeOptional }).optional().describe("Inclusive time range."),
      commentMatch: z.string().optional().describe("Remove markers whose comment contains this text (case-insensitive)."),
    },
    destructive: true,
  },
  /* ---------------- audio ---------------- */
  {
    name: "get_audio_info",
    title: "Audio info",
    description:
      "List the layers with audio in a comp: audio switch, Audio Levels (dB, keyframes), in/out points, source file and duration, " +
      "applied effects. Read-only. (ExtendScript cannot read sample rate; use audio_to_keyframes / detect_beats to analyse loudness.)",
    input: {
      comp: compRef,
      layers: layersRef.describe("Only these layers (default: every layer with audio)."),
      withKeys: z.boolean().optional().describe("Include Audio Levels keyframes (default true, max 50)."),
    },
    readOnly: true,
  },
  {
    name: "set_audio_levels",
    title: "Set audio levels / fades",
    description:
      "Set a layer's Audio Levels in dB (0 = unchanged, negative = quieter), statically, at 'time', or as a list of keys; " +
      "fadeIn/fadeOut (seconds) add keyframes from/to silentDb (default -48 dB) at the layer's in/out point. Can also switch the " +
      "audio on/off. clearKeys=true removes existing level keys first.",
    input: {
      comp: compRef,
      layer: layerRef,
      level: z.union([z.number(), z.array(z.number()).length(2)]).optional().describe("Level in dB (number for both channels or [left, right])."),
      time: optTime,
      keys: z
        .array(z.object({ time, level: z.union([z.number(), z.array(z.number()).length(2)]) }))
        .optional()
        .describe("Keyframes [{time, level}] in dB."),
      fadeIn: z.number().optional().describe("Fade-in length in seconds from the layer's in point."),
      fadeOut: z.number().optional().describe("Fade-out length in seconds ending at the layer's out point."),
      silentDb: z.number().optional().describe("Level used as silence for fades (default -48)."),
      clearKeys: z.boolean().optional().describe("Delete existing Audio Levels keyframes first."),
      audioEnabled: z.boolean().optional().describe("Turn the layer's audio switch on/off."),
    },
  },
  {
    name: "audio_to_keyframes",
    title: "Convert audio to keyframes",
    description:
      "Run Animation > Keyframe Assistant > Convert Audio to Keyframes for one audio layer: opens the comp in the viewer, selects " +
      "only that layer and creates an 'Audio Amplitude' null with Left/Right/Both Channels sliders keyed every frame. Returns the " +
      "new layer, slider property paths and an expression to link to. The work area is temporarily set to the layer's span unless fullLayer=false.",
    input: {
      comp: compRef,
      layer: layerRef.describe("Layer with audio."),
      name: z.string().optional().describe("Rename the created amplitude layer."),
      fullLayer: z.boolean().optional().describe("Analyse the whole layer (default true) instead of the current work area."),
    },
    timeoutMs: 180_000,
  },
  {
    name: "detect_beats",
    title: "Detect beats",
    description:
      "Find beats/peaks in an 'Audio Amplitude' layer (from audio_to_keyframes; created automatically from 'audioLayer' when missing): " +
      "samples the channel slider per frame and picks local peaks above threshold (fraction of the max, default 0.5) at least " +
      "minGap seconds apart (default 0.25). Optionally adds a comp (or layer) marker per beat. Returns beat times in seconds and an average BPM.",
    input: {
      comp: compRef,
      amplitudeLayer: layerRef.optional().describe("Audio Amplitude layer (default: the first one in the comp)."),
      audioLayer: layerRef.optional().describe("Audio layer to convert when there is no amplitude layer yet."),
      channel: z.enum(["both", "left", "right"]).optional().describe("Channel slider to analyse (default 'both')."),
      threshold: z.number().min(0).max(1).optional().describe("Peak threshold as a fraction of the max amplitude (default 0.5)."),
      absoluteThreshold: z.number().optional().describe("Absolute slider value threshold (overrides threshold)."),
      minGap: z.number().optional().describe("Minimum seconds between beats (default 0.25)."),
      startTime: timeOptional.describe("Analyse from this time (default 0)."),
      endTime: timeOptional.describe("Analyse until this time (default comp end)."),
      addMarkers: z.boolean().optional().describe("Add a marker at every beat."),
      markerLayer: layerRef.optional().describe("Put beat markers on this layer instead of the comp."),
      markerComment: z.string().optional().describe("Marker comment (default 'beat'); a running number is appended unless numberMarkers=false."),
      numberMarkers: z.boolean().optional().describe("Append the beat number to the comment (default true)."),
      markerLabel: z.number().int().min(0).max(16).optional().describe("Marker label color index."),
      detail: z.boolean().optional().describe("Also return frame and amplitude per beat."),
      limit: z.number().int().optional().describe("Max beats returned (default 500)."),
    },
    timeoutMs: 180_000,
  },
  /* ---------------- time ---------------- */
  {
    name: "time_convert",
    title: "Convert time",
    description:
      "Convert between seconds, frames and timecode using a comp's frame rate, drop-frame setting and Start Timecode " +
      "(displayStartTime). Input auto-detects: number = seconds, '48f' = frames, 'HH:MM:SS:FF' = timecode (';' = drop-frame), '2.5s'. " +
      "'timecode' in the result is measured from the comp start (what other tools accept); 'displayTimecode' is what AE shows. Read-only.",
    input: {
      comp: compRef,
      value: z.union([z.number(), z.string()]).optional().describe("Value to convert."),
      values: z.array(z.union([z.number(), z.string()])).optional().describe("Several values to convert at once."),
      from: z
        .enum(["auto", "seconds", "frames", "timecode", "display_timecode"])
        .optional()
        .describe("Input unit (default auto). display_timecode = timecode as shown in AE (Start Timecode is subtracted)."),
      fps: z.number().optional().describe("Frame rate override (no comp needed when given)."),
      dropFrame: z.boolean().optional().describe("Force drop-frame timecode on/off (29.97/59.94)."),
    },
    readOnly: true,
  },
];
