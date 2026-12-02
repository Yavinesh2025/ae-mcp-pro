# Tool reference

AE MCP Pro exposes **216 tools** in 11 groups. Generated from the tool definitions by `tools/gen-docs.mjs` - do not edit by hand.

Conventions: `comp` = name, 'Folder/Name' path or item id (omit for the active comp) - `layer` = 1-based index, name or {id} - property paths like `Transform/Position` or `Effects/Gaussian Blur/Blurriness` - times in seconds, `12f` or `HH:MM:SS:FF` - colors `#RRGGBB`.

## Groups

- [System & scripting](#system--scripting) (7)
- [Project & footage](#project--footage) (27)
- [Compositions](#compositions) (17)
- [Layers](#layers) (37)
- [Properties, keyframes & expressions](#properties-keyframes--expressions) (26)
- [Effects & presets](#effects--presets) (17)
- [Text](#text) (18)
- [Shapes & masks](#shapes--masks) (18)
- [Render, export & previews](#render-export--previews) (14)
- [3D, markers & audio](#3d-markers--audio) (19)
- [Workflow, selection & audits](#workflow-selection--audits) (16)

## System & scripting

### `bridge_status` *(read-only)*

Check the connection to After Effects: whether AE is running, whether the bridge panel is open, which transport is used (panel = fast, direct = AfterFX -r, no panel needed), installed AE versions, and a live ping. Call this first if anything fails.

### `launch_after_effects`

Start After Effects if it is not running (newest installed version unless 'version' is given, e.g. '2026'), optionally opening a project file, and wait until it answers scripts.

| Argument | Type | Required | Description |
|---|---|---|---|
| `version` | string |  | Installed version year, e.g. '2025' or '2026'. Default: newest. |
| `projectPath` | string |  | Optional .aep file to open. |
| `waitSeconds` | number |  | How long to wait for AE to become scriptable (default 180). |

### `install_bridge_panel`

Copy the AE-MCP-Pro-Bridge.jsx panel into After Effects' ScriptUI Panels folder(s) so it appears under the Window menu. The panel makes every call ~10x faster than direct mode. Writing into Program Files may need an elevated terminal; the result explains the fallback (File > Scripts > Run Script File).

| Argument | Type | Required | Description |
|---|---|---|---|
| `version` | string |  | Only this AE version (e.g. '2026'). Default: all installed. |

### `get_app_info` *(read-only)*

After Effects version, build, OS, memory use, number of installed effects/fonts, and open project summary.

### `run_script` *(destructive)*

Execute arbitrary ExtendScript (ES3 JavaScript) inside After Effects and return the value of the last expression. Use it for anything no dedicated tool covers. The full AE scripting DOM is available (app, app.project, CompItem, ...), plus the AEMCP helper library (AEMCP.getComp(ref), AEMCP.getLayer(comp, ref), AEMCP.getProp(layer, path), AEMCP.describeLayer(L), AEMCP.call('<tool name>', args)). AE objects in the result are summarized to JSON. With wrapInFunction=true the code is a function body: use `return`, and read inputs from `args`. Runs inside one undo group.

| Argument | Type | Required | Description |
|---|---|---|---|
| `code` | string | yes | ExtendScript source. No let/const/arrow functions (ES3). |
| `wrapInFunction` | boolean |  | Treat code as a function body (use return). |
| `args` | object |  | Values passed to the function as `args` (wrapInFunction only). |
| `timeoutSeconds` | number |  | Max seconds to wait (default 60). |

### `run_script_file` *(destructive)*

Execute an ExtendScript .jsx/.jsxbin file inside After Effects and return its final value.

| Argument | Type | Required | Description |
|---|---|---|---|
| `path` | string | yes | Absolute path to the script file. |

### `batch` *(destructive)*

Run many tool commands in ONE round trip and ONE undo step (much faster than separate calls). Each entry is {command: '<tool name>', args: {...}} using the same argument names as the individual tools. Only tools that run inside AE can be batched (not bridge_status/launch_after_effects/install_bridge_panel/preview tools that return images). Stops at the first error unless stopOnError=false.

| Argument | Type | Required | Description |
|---|---|---|---|
| `commands` | object[] | yes | Commands to run in order. |
| `stopOnError` | boolean |  | Stop at the first failing command (default true). |

## Project & footage

### `get_project_info` *(read-only)*

Summary of the open project: file path (null if never saved), dirty flag, color settings (bitsPerChannel, workingSpace, workingGamma, linearBlending, linearizeWorkingSpace), time display (timeDisplayType, framesCountType, feet+frames, footage timecode start, displayStartFrame), expression engine, GPU engine, item counts by kind (composition/folder/footage/still/video/audio/solid/placeholder/missing), render queue size, active item and project panel selection.

### `list_items` *(read-only)*

List project items with filters. Each entry: id, name, type, kind (composition|folder|solid|placeholder|still|video|audio), path, size, duration, fps, usedIn count, file + missing flag for footage. Use the ids in other tools. Default limit 200.

| Argument | Type | Required | Description |
|---|---|---|---|
| `type` | string \| string[] |  | Kind(s): composition, folder, footage (any file footage), still, video, audio, solid, placeholder. |
| `folder` | string,number |  | Only items inside this folder (name/path/id or 'root'). |
| `recursive` | boolean |  | With folder: include subfolders' contents (default true). |
| `name` | string |  | Case-insensitive substring of the item name. |
| `nameRegex` | string |  | Regular expression tested against the item name (case-insensitive by default). |
| `regexFlags` | string |  | Flags for nameRegex (default 'i'; pass '' for case-sensitive). |
| `missingOnly` | boolean |  | Only footage whose file is missing. |
| `unusedOnly` | boolean |  | Only comps/footage not used in any composition. |
| `selectedOnly` | boolean |  | Only items selected in the Project panel. |
| `limit` | integer |  | Max items returned (default 200). |
| `offset` | integer |  | Skip this many matches (paging). |

### `get_item_info` *(read-only)*

Full details for one project item. Footage: source file / missingFootagePath, interpretation (alphaMode, premulColor, invertAlpha, hasAlpha, native/conform/display frame rate, loop, field separation, pulldown, pixel aspect), proxy. Comps: comp summary. AV items: usedIn [{id,name}] of comps that use it. Folders: children (limit, default 100).

| Argument | Type | Required | Description |
|---|---|---|---|
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `limit` | integer |  | Folders: max children listed (default 100). |

### `find_missing_footage` *(read-only)*

List file-based footage items whose source files are missing, with the original path AE expected (missingFootagePath) and how often each is used. Placeholders are excluded unless includePlaceholders.

| Argument | Type | Required | Description |
|---|---|---|---|
| `includePlaceholders` | boolean |  | Also list placeholder items (AE treats them as missing). |

### `list_color_profiles` *(read-only)*

Color profile names valid for set_project_settings workingSpace (plus the current one). Optional substring filter.

| Argument | Type | Required | Description |
|---|---|---|---|
| `filter` | string |  | Case-insensitive substring, e.g. 'rec.709' or 'srgb'. |

### `set_project_settings`

Change project settings (File > Project Settings) without a dialog. Pass only what should change; returns the changed keys and the new project info. Unsupported settings in this AE version fail with a clear message.

| Argument | Type | Required | Description |
|---|---|---|---|
| `bitsPerChannel` | number \| number \| number |  | Color depth: 8, 16 or 32 (float). |
| `workingSpace` | string |  | Working color space name from list_color_profiles, e.g. 'sRGB IEC61966-2.1', or 'None'. |
| `workingGamma` | number \| number |  | Working gamma 2.2 or 2.4 (when workingSpace is None). |
| `linearizeWorkingSpace` | boolean |  | Linearize the working space. |
| `linearBlending` | boolean |  | Blend colors using 1.0 gamma. |
| `compensateForSceneReferredProfiles` | boolean |  | Compensate for scene-referred profiles. |
| `timeDisplayType` | `timecode` \| `frames` |  | Time display style. |
| `framesCountType` | `start_0` \| `start_1` \| `timecode_conversion` |  | Frame numbering when displaying frames. |
| `framesUseFeetFrames` | boolean |  | Display frames as feet+frames. |
| `feetFramesFilmType` | `16mm` \| `35mm` |  | Film type for feet+frames. |
| `footageTimecodeDisplayStartType` | `source` \| `zero` |  | Footage start time: from source media or 0. |
| `displayStartFrame` | number \| number |  | Number frames starting at 0 or 1. |
| `expressionEngine` | `extendscript` \| `javascript-1.0` |  | Expression engine. |

### `new_project` *(destructive)*

Close the open project and start a new empty one. If the open project has unsaved changes you MUST pass saveCurrent (true or a .aep path) or discardChanges:true, otherwise it fails (no Save dialog is ever shown). Affects everything open in AE.

| Argument | Type | Required | Description |
|---|---|---|---|
| `saveCurrent` | boolean,string |  | Save the open project first: true = save to its own file (fails if it was never saved), or a .aep path (save as). |
| `discardChanges` | boolean |  | Required (true) when the open project has unsaved changes and saveCurrent is not given; those changes are lost. |
| `overwrite` | boolean |  | Allow saveCurrent to replace an existing different .aep file. |

### `open_project` *(destructive)*

Open a .aep/.aepx (or .aet template) file, replacing the open project. Same unsaved-changes rule as new_project: pass saveCurrent or discardChanges:true when the open project is dirty. Warning dialogs during open are suppressed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `path` | string | yes | Absolute path of the project file to open. |
| `saveCurrent` | boolean,string |  | Save the open project first: true = save to its own file (fails if it was never saved), or a .aep path (save as). |
| `discardChanges` | boolean |  | Required (true) when the open project has unsaved changes and saveCurrent is not given; those changes are lost. |
| `overwrite` | boolean |  | Allow saveCurrent to replace an existing different .aep file. |

### `save_project` *(destructive)*

Save the open project. No args = save to its current file (fails if it was never saved: pass 'path', no dialog). path = save as (the open project then points to the new file; existing other files need overwrite:true). incremental = save as '<name>_001.aep', '_002', ... next to the current file (or next to 'path'). asCopy + path = copy the saved .aep on disk to 'path' without changing which file is open (needs saveFirst:true if dirty).

| Argument | Type | Required | Description |
|---|---|---|---|
| `path` | string |  | Target .aep/.aepx path ('.aep' is appended if missing). Folders are created. |
| `incremental` | boolean |  | Save with the next free _NNN suffix. |
| `asCopy` | boolean |  | Write a copy to 'path'; the open project keeps its file. |
| `saveFirst` | boolean |  | asCopy only: save the open project to its own file first if it has unsaved changes. |
| `overwrite` | boolean |  | Allow replacing an existing different file at 'path'. |

### `close_project` *(destructive)*

Close the open project (AE is left with an empty untitled project). Dirty projects need saveCurrent (true or path) or discardChanges:true; never shows a dialog.

| Argument | Type | Required | Description |
|---|---|---|---|
| `saveCurrent` | boolean,string |  | Save the open project first: true = save to its own file (fails if it was never saved), or a .aep path (save as). |
| `discardChanges` | boolean |  | Required (true) when the open project has unsaved changes and saveCurrent is not given; those changes are lost. |
| `overwrite` | boolean |  | Allow saveCurrent to replace an existing different .aep file. |

### `import_file`

Import one file (footage, image, image sequence, audio, layered PSD/AI as comp, or another .aep) into the project. Fails clearly if the file is missing or can't be imported as requested. Returns the main item plus every item created (e.g. the layers folder of a comp import).

| Argument | Type | Required | Description |
|---|---|---|---|
| `path` | string | yes | Absolute file path (for a sequence: any frame of it). |
| `importAs` | `footage` \| `comp` \| `comp_cropped_layers` \| `project` |  | How to import: footage (default for media), comp / comp_cropped_layers (layered PSD/AI as a composition), project (.aep into this project). Fails listing the possible modes if the file can't be imported that way. |
| `sequence` | boolean |  | Import as an image sequence: path = any frame of a numbered sequence (e.g. shot_0001.png). |
| `forceAlphabetical` | boolean |  | Image sequence: use alphabetical order instead of numbers. |
| `folder` | string,number |  | Project folder to put the imported item(s) in (name/path/id). Omit for the root. |
| `name` | string |  | Rename the imported item. |

### `import_files`

Import several files with the same options in one call. Continues past failures (stopOnError to stop) and returns imported items and per-file errors.

| Argument | Type | Required | Description |
|---|---|---|---|
| `paths` | string[] | yes | Absolute file paths. |
| `importAs` | `footage` \| `comp` \| `comp_cropped_layers` \| `project` |  | How to import: footage (default for media), comp / comp_cropped_layers (layered PSD/AI as a composition), project (.aep into this project). Fails listing the possible modes if the file can't be imported that way. |
| `sequence` | boolean |  | Import as an image sequence: path = any frame of a numbered sequence (e.g. shot_0001.png). |
| `forceAlphabetical` | boolean |  | Image sequence: use alphabetical order instead of numbers. |
| `folder` | string,number |  | Project folder to put the imported item(s) in (name/path/id). Omit for the root. |
| `stopOnError` | boolean |  | Stop at the first failed file (default false). |

### `import_placeholder`

Create a placeholder footage item (stand-in for media you will add later). Defaults 1920x1080, 30 fps, 10 s.

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Placeholder name. |
| `width` | integer |  | Width in px (default 1920). |
| `height` | integer |  | Height in px (default 1080). |
| `frameRate` | number |  | Frames per second (default 30). |
| `duration` | number |  | Duration in seconds (default 10). |
| `folder` | string,number |  | Folder: name, 'Folder/Sub' path, item id, or 'root'. Omit for the project root. |

### `create_folder`

Create a folder in the Project panel, optionally inside another folder. reuseExisting returns an existing same-named folder.

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string | yes | Folder name. |
| `parent` | string,number |  | Parent folder (name/path/id). Omit for the root. |
| `reuseExisting` | boolean |  | If a folder with this name already exists in the parent, return it instead. |

### `move_items`

Move project items into a folder (or back to the root). A folder cannot be moved into itself or its subfolders.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string | yes | One item ref, an array of refs (name, 'Folder/Name' path, or item id), or 'selected' (project panel selection). |
| `folder` | string,number |  | Destination folder (name/path/id) or 'root' (default). |

### `rename_item`

Rename a project item (comp, footage, solid, folder).

| Argument | Type | Required | Description |
|---|---|---|---|
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `name` | string | yes | New name. |

### `delete_items` *(destructive)*

Delete project items (removes them from every comp that uses them). Non-empty folders need allowNonEmptyFolders:true (their contents are deleted too). Undoable in AE. Returns what was removed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string | yes | One item ref, an array of refs (name, 'Folder/Name' path, or item id), or 'selected' (project panel selection). |
| `allowNonEmptyFolders` | boolean |  | Allow deleting folders together with their contents. |

### `set_item_label`

Set the label color (0 = none, 1-16 = label colors from Preferences > Labels) and/or the comment of project items.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string | yes | One item ref, an array of refs (name, 'Folder/Name' path, or item id), or 'selected' (project panel selection). |
| `label` | integer |  | Label index 0-16. |
| `comment` | string |  | Project panel comment text. |

### `select_items`

Select items in the Project panel (replaces the selection unless addToSelection). items 'none' or [] clears it.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string \| string \| string,number[] | yes | Items to select, or 'none'. |
| `addToSelection` | boolean |  | Keep the current selection and add to it. |

### `replace_footage` *(destructive)*

Replace a footage item's source everywhere it is used. mode: file (default; new file at 'path'), sequence (image sequence starting at 'path'), solid (color/name/width/height/pixelAspect), placeholder (name/width/height/frameRate/duration). Unspecified sizes keep the item's current values.

| Argument | Type | Required | Description |
|---|---|---|---|
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `mode` | `file` \| `sequence` \| `solid` \| `placeholder` |  | Replacement kind (default file). |
| `path` | string |  | file / sequence: absolute path of the new file (or first frame). |
| `forceAlphabetical` | boolean |  | sequence: alphabetical order. |
| `color` | string \| number[] |  | solid: color (default mid grey). |
| `name` | string |  | New item name (solid/placeholder name, or rename after a file replace). |
| `width` | integer |  | solid/placeholder width. |
| `height` | integer |  | solid/placeholder height. |
| `pixelAspect` | number |  | solid pixel aspect ratio. |
| `frameRate` | number |  | placeholder fps. |
| `duration` | number |  | placeholder duration in seconds. |

### `reload_footage`

Reload file-based footage from disk (after the files changed). Pass items, or all:true for every file footage item.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string \| string |  | Footage items to reload, or 'all'. |
| `all` | boolean |  | Reload every file-based footage item. |

### `set_footage_interpretation`

Change footage interpretation (Interpret Footage dialog) for one or more footage items: alpha handling, conform frame rate, looping, fields, 3:2 pulldown removal, pixel aspect. Returns the new interpretation of each item.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] \| string | yes | One item ref, an array of refs (name, 'Folder/Name' path, or item id), or 'selected' (project panel selection). |
| `alphaMode` | `ignore` \| `straight` \| `premultiplied` |  | Alpha interpretation. |
| `premulColor` | string \| number[] |  | Matte color for premultiplied alpha. |
| `invertAlpha` | boolean |  | Invert the alpha channel. |
| `guessAlphaMode` | boolean |  | Let AE guess the alpha mode (applied before alphaMode). |
| `conformFrameRate` | number |  | Assume this frame rate (0 = use the file's native rate). Not for stills. |
| `loop` | integer |  | Number of times the footage loops. |
| `fieldSeparation` | `off` \| `upper` \| `lower` |  | Separate fields: off, upper field first, lower field first. 'off' also resets removePulldown to OFF. |
| `highQualityFieldSeparation` | boolean |  | High-quality field separation. |
| `guessPulldown` | `PULLDOWN_3_2` \| `ADVANCE_24P` |  | Guess the pulldown phase (needs fields separated). |
| `removePulldown` | string |  | Pulldown phase to remove: 'OFF' or a PulldownPhase name (WSSWW, SSWWW, SWWWS, WWWSS, WWSSW, WWWSW_24P_ADVANCE, ...). Needs fieldSeparation upper/lower. |
| `pixelAspect` | number |  | Pixel aspect ratio, e.g. 1 (square), 2 (anamorphic 2:1). |

### `set_proxy`

Manage the proxy of a footage item or comp: set it from a file (path; sequence:true for an image sequence), a solid or a placeholder, clear it (clear:true), and/or toggle useProxy.

| Argument | Type | Required | Description |
|---|---|---|---|
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `path` | string |  | Proxy file (or first frame of a sequence). |
| `sequence` | boolean |  | Treat path as an image sequence. |
| `forceAlphabetical` | boolean |  | Sequence: alphabetical order. |
| `solid` | object |  | Use a solid as proxy. |
| `placeholder` | object |  | Use a placeholder as proxy. |
| `clear` | boolean |  | Remove the proxy. |
| `useProxy` | boolean |  | Turn proxy use on/off. |

### `remove_unused_footage` *(destructive)*

File > Dependencies > Remove Unused Footage: delete every footage item not used in any comp. Returns the count removed.

### `reduce_project` *(destructive)*

File > Dependencies > Reduce Project: keep only the given compositions and everything they use; delete all other items. Returns the count removed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `keep` | string,number \| string,number[] | yes | Composition(s) to keep (name/path/id). |

### `consolidate_footage` *(destructive)*

File > Dependencies > Consolidate All Footage: merge duplicate footage items that point at the same file. Returns the count removed.

### `collect_files` *(destructive)*

Copy the project's footage files (and a copy of the saved .aep) into targetFolder, like File > Dependencies > Collect Files, WITHOUT changing the open project or its file path. Footage goes to <targetFolder>/<footageFolderName>/ (image sequences get their own subfolder with all frames). The .aep copy still points at the ORIGINAL footage paths; the tool also writes collect-report.json (item -> original/copied path) and relink-collected.jsx, which relinks every footage item to the copied files when run (File > Scripts > Run Script File, or run_script_file) after opening the copy. Proxies are not collected. Copying blocks AE while it runs: use dryRun first to see file count and total bytes.

| Argument | Type | Required | Description |
|---|---|---|---|
| `targetFolder` | string | yes | Destination folder (created if missing). |
| `footageFolderName` | string |  | Footage subfolder name (default 'Footage'). |
| `comps` | string,number \| string,number[] |  | Only footage used (also via nested precomps) by these comps. |
| `usedOnly` | boolean |  | Without comps: skip footage not used in any comp. |
| `includeProject` | boolean |  | Copy the saved .aep too (default true; skipped with a warning if never saved). |
| `saveFirst` | boolean |  | Save the open project to its own file first if it has unsaved changes. |
| `overwrite` | boolean |  | Replace files that already exist in the target (default: skip them). |
| `dryRun` | boolean |  | Only report what would be copied (no files written). |

## Compositions

### `create_comp`

Create a new composition. Size comes from 'preset' or width/height (default 1920x1080), 30 fps, 10 s, square pixels. Optionally put it in a project folder (created if missing) and open it in the viewer. Returns the full comp description (id, settings).

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string |  | Comp name (default 'Comp N'). |
| `preset` | string |  | Size preset; width/height override it. Valid: '1080p' (1920x1080), '720p', '4k'/'uhd' (3840x2160), 'dci4k' (4096x2160), '2k', '1440p', '8k', '480p', 'instagram_square' (1080x1080), 'instagram_portrait' (1080x1350), 'instagram_story'/'instagram_reel'/'youtube_short'/'tiktok'/'vertical' (1080x1920), 'youtube', 'twitter' (1280x720), 'facebook_cover' (1640x624). |
| `width` | integer |  | Width in pixels (4-30000). |
| `height` | integer |  | Height in pixels (4-30000). |
| `pixelAspect` | number |  | Pixel aspect ratio (default 1). |
| `duration` | number,string |  | Duration: seconds, '120f' frames or timecode (default 10 s). |
| `frameRate` | number |  | Frames per second (default 30). |
| `bgColor` | string \| number[] |  | Background color '#RRGGBB' or [r,g,b] (default black). |
| `folder` | string,number |  | Project folder name, 'A/B' path or id. A missing name/path is created at the project root. |
| `open` | boolean |  | Open the new comp in the viewer (makes it active). Default false. |

### `list_comps` *(read-only)*

List compositions in the project with a summary (id, name, folder path, size, fps, duration, layer count, how many comps use it). Filter by name substring, folder (includes subfolders) or unused-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string |  | Case-insensitive substring of the comp name. |
| `folder` | string,number |  | Only comps inside this project folder (name, path or id). |
| `unusedOnly` | boolean |  | Only comps not nested in any other comp (top-level comps). |
| `limit` | integer |  | Max comps returned (default 200). 'total' still counts all matches. |

### `get_comp_info` *(read-only)*

Full settings of a composition (size, fps, duration, work area, current time, motion blur / shutter settings, renderer and valid renderers, resolution, flags), a compact layer list (index, name, type, in/out, parent index, source), comp marker count and which comps use it.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layerLimit` | integer |  | Max layers listed (default 100). |

### `set_comp_settings`

Change any composition settings in one call; only passed keys change. Returns the list of changed keys and the new settings. Note: changing width/height here does NOT move layers (use resize_comp to scale content, crop_comp_to_region to crop).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Rename the comp. |
| `width` | integer |  | Width in px (4-30000). Layers are not moved. |
| `height` | integer |  | Height in px (4-30000). Layers are not moved. |
| `pixelAspect` | number |  | Pixel aspect ratio, e.g. 1 or 0.9. |
| `duration` | number,string |  | Comp duration (seconds, 'Nf' or timecode). For layer-aware changes use set_comp_duration. |
| `frameRate` | number |  | Frames per second (1-999). |
| `bgColor` | string \| number[] |  | Background color. |
| `motionBlur` | boolean |  | Comp motion blur switch (enables blur for layers with their MB switch on). |
| `shutterAngle` | number |  | Shutter angle in degrees (0-720). |
| `shutterPhase` | number |  | Shutter phase in degrees (-360 to 360). |
| `motionBlurSamplesPerFrame` | integer |  | Motion blur samples per frame (2-64). |
| `motionBlurAdaptiveSampleLimit` | integer |  | Adaptive sample limit (16-256). |
| `frameBlending` | boolean |  | Comp frame blending switch. |
| `draft3d` | boolean |  | Draft 3D mode. |
| `renderer` | string |  | 3D renderer: 'classic3d', 'advanced3d', 'cinema4d', or a raw id from get_comp_info.renderers (e.g. 'ADBE Advanced 3d'). |
| `resolutionFactor` | integer \| integer[] \| `full` \| `half` \| `third` \| `quarter` |  | Preview resolution: 'full'\|'half'\|'third'\|'quarter', a factor (2 = half) or [x,y]. |
| `displayStartTime` | number,string |  | Timecode/frame number the comp timeline starts at (seconds). |
| `preserveNestedFrameRate` | boolean |  | Preserve frame rate when nested or in render queue. |
| `preserveNestedResolution` | boolean |  | Preserve resolution when nested. |
| `hideShyLayers` | boolean |  | Hide layers whose shy switch is on in the timeline. |
| `dropFrame` | boolean |  | Drop-frame timecode (29.97/59.94 fps). |

### `duplicate_comp`

Duplicate a composition. With deep=true, nested precomps are duplicated recursively too and the copies are relinked, so the new comp tree is fully independent of the original (each shared precomp is copied once).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `newName` | string |  | Name of the duplicate (default: AE's auto name, e.g. 'Main 2'). |
| `deep` | boolean |  | Also duplicate all nested precomps recursively and relink them (default false). |
| `nestedSuffix` | string |  | deep only: suffix added to duplicated precomp names, e.g. ' v2' (default: AE's auto name). |
| `folder` | string,number |  | Project folder name, 'A/B' path or id. A missing name/path is created at the project root. |

### `open_comp`

Open a composition in the Composition viewer and make it the active item (what 'active comp' refers to). Optionally jump to a time.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number | yes | Composition name, 'Folder/Name' path, or item id. |
| `time` | number,string |  | Optional time to move the playhead to. |

### `set_current_time`

Move a composition's current-time indicator (playhead) to a time. Affects what get/preview tools see 'now'.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `time` | number,string | yes | Time: seconds, '12f' frames or 'HH:MM:SS:FF' timecode (0 to comp duration). |

### `set_work_area`

Set the composition work area (the range used by previews and default renders). Give start plus end or duration; giving only start keeps the current end.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `start` | number,string |  | Work area start (default: current start). |
| `end` | number,string |  | Work area end (exclusive of duration; must be after start). |
| `duration` | number,string |  | Work area length (alternative to end). |

### `trim_comp_to_work_area`

Like Composition > Trim Comp to Work Area: the comp duration becomes the work area length and all layers (and comp markers) shift earlier so the work area start becomes time 0. Locked layers are handled.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `shiftMarkers` | boolean |  | Also shift comp markers (default true). |

### `precompose`

Pre-compose layers into a new composition (Layer > Pre-compose). moveAllAttributes=true (default) moves effects/masks/transforms into the new comp, which gets the parent comp's size; false (single layer only) leaves attributes on the precomp layer and sizes the new comp to the layer. Returns the new comp and the precomp layer that replaced the layers.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `name` | string |  | Name of the new comp (default '<first layer name> Comp'). |
| `moveAllAttributes` | boolean |  | Move all attributes into the new comp (default true). |
| `openNew` | boolean |  | Open the new comp in the viewer (default false). |
| `folder` | string,number |  | Project folder name, 'A/B' path or id. A missing name/path is created at the project root. |

### `create_comp_from_footage`

Create compositions from project footage items (or all footage in a folder). mode 'single' = one comp containing all items as layers (first item on top; with sequence=true they play one after another, optionally overlapping); mode 'each' = one comp per item named after it. Size/fps come from the first video item; stills use stillDuration and the fallback frameRate.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number \| string,number[] | yes | Footage items (name, path or id), or a folder to use all its footage. |
| `mode` | `single` \| `each` |  | 'single' (default) or 'each'. |
| `name` | string |  | single mode: comp name (default: first item's name). |
| `namePrefix` | string |  | each mode: prefix for the comp names. |
| `sequence` | boolean |  | single mode: place layers one after another in time (default false = all start at 0). |
| `overlap` | number,string |  | sequence: overlap between consecutive layers (seconds/frames, default 0). |
| `width` | integer |  | Override comp width. |
| `height` | integer |  | Override comp height. |
| `frameRate` | number |  | Frame rate for comps of stills only, or override for all if given (default: from footage, else 30). |
| `stillDuration` | number,string |  | Duration of still images (default 5 s). |
| `duration` | number,string |  | Override the comp duration (default: footage length or sum in sequence mode). |
| `folder` | string,number |  | Project folder name, 'A/B' path or id. A missing name/path is created at the project root. |
| `open` | boolean |  | single mode: open the comp in the viewer. |

### `get_comp_flowchart` *(read-only)*

Nesting tree of a composition: its precomps recursively (with the layer indexes that use each), plus the reverse tree of comps that use it. With project=true, returns the trees of all top-level comps instead. Optionally lists footage sources per comp.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `project` | boolean |  | Return trees for every top-level comp (comp is ignored). |
| `depth` | integer |  | Max nesting depth to expand (default 8). |
| `includeFootage` | boolean |  | Also list footage/solid sources per comp (default false). |
| `maxNodes` | integer |  | Stop expanding after this many comp nodes (default 400). |

### `resize_comp`

Scale a composition and everything in it (like the classic 'Scale Composition' script): unparented layers are scaled around the top-left via a temporary 3D null, the comp size changes, and camera zoom/focus distance/aperture are scaled. Give a 'scale' factor, or width and/or height (one side keeps the aspect ratio; both sides may scale non-uniformly). Pixel-based effect values are not scaled.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `scale` | number |  | Uniform factor, e.g. 0.5 (half) or 2 (double). |
| `width` | integer |  | New width in px. |
| `height` | integer |  | New height in px. |
| `scaleCameras` | boolean |  | Scale camera zoom/focus/aperture (default true). |

### `set_comp_duration`

Change a composition's duration. When lengthening, layers that ended at the old end are extended to the new end (extendLayers, default true) and a work area that ended at the old end follows. recursive=true also lengthens nested precomps that are too short (and their layers). Footage layers can only be extended up to their source length; those are reported in notExtended.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `duration` | number,string | yes | New duration: seconds, 'Nf' frames or timecode. |
| `extendLayers` | boolean |  | Extend layers ending at the old end (default true). |
| `recursive` | boolean |  | Also lengthen nested precomps as needed (default false). |

### `find_comp_usage` *(read-only)*

Find which compositions use a comp or footage item, with the layer indexes/names that reference it. transitive=true also lists every comp that contains it indirectly (ancestors up the nesting chain).

| Argument | Type | Required | Description |
|---|---|---|---|
| `item` | string,number | yes | Comp or footage item: name, 'Folder/Name' path or id. |
| `transitive` | boolean |  | Also list indirect (ancestor) comps. |

### `crop_comp_to_region`

Crop a composition to a rectangle given in current comp pixels (left, top, width, height): the comp is resized and every unparented layer (including keyframes, cameras' points of interest) is shifted by -left/-top so the content stays in place. Layers driven by position expressions are reported in notes.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `left` | number |  | Left edge of the region in px (default 0). |
| `top` | number |  | Top edge of the region in px (default 0). |
| `width` | integer | yes | Region width in px = new comp width. |
| `height` | integer | yes | Region height in px = new comp height. |

### `get_comp_layers_at_time` *(read-only)*

List the layers whose in/out range covers a given time, each with 'rendered' (enabled, not hidden by solo, not a guide/null/camera/light/audio-only). Useful to know what is on screen at a frame.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `time` | number,string |  | Time to check (default: the comp's current time). |
| `onlyVisible` | boolean |  | Only layers that actually render at that time. |

## Layers

### `create_solid`

Add a solid-color layer to a composition. Size defaults to the comp size, duration to the comp duration. Returns the new layer's description (index, id, transform...). For a full-frame adjustment layer use create_adjustment_layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Layer name (default 'Solid'). |
| `color` | string \| number[] |  | Fill color as '#RRGGBB' or [r,g,b] (default mid grey). |
| `width` | integer |  | Width in px (default comp width). |
| `height` | integer |  | Height in px (default comp height). |
| `duration` | number,string |  | Layer duration (default comp duration). |
| `position` | number[] \| number[] |  | Position [x, y] (or [x, y, z]) in comp pixels. Default: comp center. |
| `inPoint` | number,string |  | Comp time where the layer starts (moves the layer in time). Default 0. |
| `index` | integer |  | Layer stack index to place the new layer at (1 = top). Default: top. |

### `create_null`

Add a null object layer (invisible controller, typically used as a parent). Optionally 3D, positioned and named.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Layer name (default 'Null'). |
| `threeD` | boolean |  | Make it a 3D layer. |
| `duration` | number,string |  | Layer duration (default comp duration). |
| `position` | number[] \| number[] |  | Position [x, y] (or [x, y, z]) in comp pixels. Default: comp center. |
| `inPoint` | number,string |  | Comp time where the layer starts (moves the layer in time). Default 0. |
| `index` | integer |  | Layer stack index to place the new layer at (1 = top). Default: top. |

### `create_adjustment_layer`

Add a full-comp adjustment layer (a comp-sized solid with the Adjustment switch on). Effects added to it affect all layers below.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Layer name (default 'Adjustment Layer'). |
| `duration` | number,string |  | Layer duration (default comp duration). |
| `inPoint` | number,string |  | Comp time where the layer starts (moves the layer in time). Default 0. |
| `index` | integer |  | Layer stack index to place the new layer at (1 = top). Default: top. |

### `add_layer_from_item`

Add a project item (imported footage, image, audio, solid or another composition = precomp) to a composition as a new layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `time` | number,string |  | Start time of the layer in the comp (default 0). |
| `index` | integer |  | Layer stack index to place the new layer at (1 = top). Default: top. |
| `name` | string |  | Rename the new layer. |
| `position` | number[] \| number[] |  | Position [x, y] (or [x, y, z]) in comp pixels. Default: comp center. |
| `duration` | number,string |  | Duration for still images (default: AE's still duration). |

### `list_layers` *(read-only)*

List the layers of a composition (compact: index, id, name, type, enabled, locked, in/out, parent index, label). Filter by type, name substring, selection or enabled state. detail=true returns the full layer description per layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `type` | `camera` \| `light` \| `text` \| `shape` \| `null` \| `adjustment` \| `precomp` \| `solid` \| `audio` \| `still` \| `footage` \| `camera` \| `light` \| `text` \| `shape` \| `null` \| `adjustment` \| `precomp` \| `solid` \| `audio` \| `still` \| `footage`[] |  | Only these layer types. |
| `name` | string |  | Case-insensitive substring of the layer name. |
| `selectedOnly` | boolean |  | Only selected layers. |
| `enabledOnly` | boolean |  | Only layers with the video (eye) switch on. |
| `detail` | boolean |  | Full description per layer (transform, blending, matte, source...). |
| `limit` | integer |  | Max layers returned (default 500). |

### `get_layer_info` *(read-only)*

Everything about one layer: switches, timing, parent, blending/matte, transform values at a time (with keyframe counts and expressions), effect and mask names, source item, quality, content rectangle (sourceRect) and comp-space bounds (2D layers).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `time` | number,string |  | Time at which values/bounds are read (default current comp time). |
| `allTransform` | boolean |  | Include unmodified transform properties too (orientation, X/Y rotation...). |

### `get_layer_bounds` *(read-only)*

Measure layers' content rectangle (sourceRectAtTime, layer space) and their comp-space bounding box (left/top/right/bottom/center) at a time, plus the union box. Use before positioning/aligning. 2D layers are exact; 3D layers are projected through the camera. Read-only (a temporary helper layer may be created and removed for 3D layers).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |
| `corners` | boolean |  | Also return the 4 transformed corner points. |

### `delete_layers` *(destructive)*

Delete layers from a composition. Locked layers are refused unless force=true. Returns what was removed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `force` | boolean |  | Also delete locked layers. |

### `duplicate_layer`

Duplicate a layer (with effects, masks, keyframes) one or more times. Copies are placed directly above the original.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `count` | integer |  | Number of copies (default 1). |
| `newName` | string |  | Name for the copies. With count>1, ' 1', ' 2'... is appended, or '#' is replaced by the number. |

### `rename_layer`

Rename one layer in a composition. Returns the updated layer description (index, id, new name).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `name` | string | yes | New layer name. |

### `move_layer`

Change a layer's position in the layer stack: to an index (1 = top), 'top', 'bottom', or directly before (above) / after (below) another layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `to` | integer \| `top` \| `bottom` |  | Target index (1 = top) or 'top'/'bottom'. |
| `before` | integer \| string \| object |  | Place directly above this layer. |
| `after` | integer \| string \| object |  | Place directly below this layer. |

### `set_parent`

Parent layers to another layer (or remove the parent with parent=null). keepTransform=true (default) keeps the layers visually in place (AE adjusts their transform values); false keeps the raw values so the layer may jump.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `parent` | integer \| string \| object \| null |  | Parent layer, or null/omitted to unparent. |
| `keepTransform` | boolean |  | Keep visual position (default true). |

### `set_layer_switches`

Set any layer switches on one or more layers: visibility (enabled), solo, shy, locked, 3D, motion blur, adjustment, guide, collapse transformations / continuously rasterize, effects on/off (fx switch), audio, preserve transparency, quality, sampling, frame blending and auto-orient. Only the given switches change. Locked layers are unlocked temporarily.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `enabled` | boolean |  | Video (eye) switch. |
| `solo` | boolean |  |  |
| `shy` | boolean |  |  |
| `locked` | boolean |  |  |
| `threeD` | boolean |  | 3D layer switch. |
| `motionBlur` | boolean |  |  |
| `adjustmentLayer` | boolean |  |  |
| `guideLayer` | boolean |  |  |
| `collapseTransformation` | boolean |  | Collapse transformations (precomps) / continuously rasterize (vectors). |
| `effectsActive` | boolean |  | fx switch: effects on/off. |
| `audioEnabled` | boolean |  | Audio (speaker) switch. |
| `preserveTransparency` | boolean |  |  |
| `quality` | `best` \| `draft` \| `wireframe` |  |  |
| `samplingQuality` | `bilinear` \| `bicubic` |  |  |
| `frameBlendingType` | `none` \| `frame_mix` \| `pixel_motion` |  |  |
| `autoOrient` | `off` \| `along_path` \| `towards_camera` \| `characters_toward_camera` |  |  |

### `set_blending_mode`

Set the blending (transfer) mode of layers and/or their Preserve Underlying Transparency switch.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `mode` | string |  | Blending mode name, e.g. 'NORMAL', 'ADD', 'SCREEN', 'MULTIPLY', 'OVERLAY', 'SOFT_LIGHT', 'COLOR_DODGE'. |
| `preserveTransparency` | boolean |  | Preserve Underlying Transparency (T switch). |

### `set_track_matte`

Use another layer as the track matte of a layer (alpha / alpha_inverted / luma / luma_inverted), or remove it (type 'none'). Uses AE 2023+ setTrackMatte (any layer can be the matte); on older AE the matte is moved directly above. The matte layer's video is switched off unless hideMatte=false.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | The layer that receives the matte. |
| `matte` | integer \| string \| object |  | The layer used as matte (required unless type='none'). |
| `type` | `alpha` \| `alpha_inverted` \| `luma` \| `luma_inverted` \| `none` |  | Matte type (default alpha). |
| `hideMatte` | boolean |  | Turn off the matte layer's video switch (default true). |

### `set_layer_timing`

Set in point, out point, start time (where the source's frame 0 sits) and/or time stretch (%, 100 = normal, 200 = half speed, negative = reversed) of layers. Order applied: stretch, startTime, inPoint, outPoint.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `inPoint` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `outPoint` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `startTime` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `stretch` | number |  | Time stretch in percent. |

### `split_layer`

Split a layer at a time (like Edit > Split Layer): the original ends at the time, a duplicate above it starts there. Returns both parts.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `time` | number,string |  | Split time (default current comp time). Must be inside the layer. |
| `newName` | string |  | Name for the second part. |

### `trim_layers_to_work_area`

Trim layers' in/out points to the comp work area (intersection). Layers fully outside the work area are skipped.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |

### `shift_layers_in_time`

Move layers earlier/later in time by an offset (keyframes move with them). Negative offset = earlier.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `offset` | number,string | yes | Offset: seconds or '12f' frames (negative = earlier). |

### `reverse_layer_time`

Time-reverse layers (like Layer > Time > Time-Reverse Layer): negates stretch and keeps the same in/out points.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |

### `enable_time_remap`

Turn time remapping on (or off with enabled=false) for footage/precomp layers. Then animate 'Time Remap' with keyframe tools, or use freeze_frame.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `enabled` | boolean |  | Default true. |

### `freeze_frame`

Freeze a footage/precomp layer on the frame shown at a time: enables time remapping and leaves a single hold keyframe.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `time` | number,string |  | Comp time of the frame to hold (default current time). |
| `extendToCompEnd` | boolean |  | Also extend the layer's out point to the end of the comp. |

### `set_transform`

Set transform properties of one or more layers. Give any of anchorPoint, position, scale (number = uniform or [x,y(,z)] %), rotation (degrees), opacity (0-100), and for 3D layers orientation [x,y,z], xRotation, yRotation. With 'time' a keyframe is set there instead of a static value. relative=true adds to the current values. Separated position dimensions are handled.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `anchorPoint` | number \| number[] |  |  |
| `position` | number \| number[] |  |  |
| `scale` | number \| number[] |  |  |
| `rotation` | number |  | Z rotation in degrees. |
| `opacity` | number |  | 0-100. |
| `orientation` | number[] |  | 3D only, degrees [x, y, z]. |
| `xRotation` | number |  | 3D only, degrees. |
| `yRotation` | number |  | 3D only, degrees. |
| `time` | number,string |  | Set a keyframe at this time instead of a static value. |
| `relative` | boolean |  | Add the values to the current ones. |

### `reset_transform` *(destructive)*

Reset transform properties to defaults (anchor = content center, position = comp center, scale 100, rotation 0, opacity 100), removing their keyframes and expressions. Limit with 'properties'.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `properties` | `anchorPoint` \| `position` \| `scale` \| `rotation` \| `opacity` \| `orientation` \| `xRotation` \| `yRotation`[] |  | Only reset these (default all). |

### `center_anchor_point`

Move each layer's anchor point to the center of its content (sourceRectAtTime) and compensate position so nothing moves visually. Works for text/shape/solid/footage layers. Keyframed anchor points are skipped.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |

### `center_layers`

Center layers' visible content in the composition, horizontally, vertically or both. Bounds = axis-aligned box of the layer's content (sourceRectAtTime) after scale/rotation/parenting, in comp pixels. Rotated layers are aligned by their rotated bounding box. 3D layers are measured through the active camera and moved iteratively (approximate). Animated positions are shifted as a whole (all keyframes). Cameras/lights are not allowed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `axis` | `both` \| `x` \| `y` |  | x = horizontal only, y = vertical only (default both). |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |

### `align_layers`

Align layers like the Align panel: left/right/top/bottom edges or hcenter/vcenter/center, relative to the comp frame, the bounding box of the given layers ('selection', default for 2+ layers) or one reference layer. Bounds = axis-aligned box of the layer's content (sourceRectAtTime) after scale/rotation/parenting, in comp pixels. Rotated layers are aligned by their rotated bounding box. 3D layers are measured through the active camera and moved iteratively (approximate). Animated positions are shifted as a whole (all keyframes). Cameras/lights are not allowed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `edge` | `left` \| `right` \| `top` \| `bottom` \| `hcenter` \| `vcenter` \| `center` | yes | hcenter = align horizontal centers (same x). |
| `relativeTo` | `comp` \| `selection` \| `layer` |  | Default: 'selection' for 2+ layers, else 'comp'. |
| `toLayer` | integer \| string \| object |  | Reference layer when relativeTo='layer' (it does not move). |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |

### `distribute_layers`

Space 3+ layers evenly along an axis, keeping the outermost ones in place: by centers (default) or equal gaps; or with an explicit pixel 'spacing' gap starting from the first layer (2+ layers). Bounds = axis-aligned box of the layer's content (sourceRectAtTime) after scale/rotation/parenting, in comp pixels. Rotated layers are aligned by their rotated bounding box. 3D layers are measured through the active camera and moved iteratively (approximate). Animated positions are shifted as a whole (all keyframes). Cameras/lights are not allowed.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `axis` | `horizontal` \| `vertical` |  | Default horizontal. |
| `by` | `center` \| `gap` |  | Equal center distances or equal gaps between boxes (default center). |
| `spacing` | number |  | Fixed gap in px between consecutive layers' boxes. |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |

### `fit_layer_to_comp`

Scale layers to the comp size based on their content rectangle: fit (contain), fill (cover), stretch (non-uniform), fit_width or fit_height, then center them (center=false to skip).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `mode` | `fit` \| `fill` \| `stretch` \| `fit_width` \| `fit_height` |  | Default fit. |
| `center` | boolean |  | Center in the comp after scaling (default true). |
| `time` | number,string |  | Comp time at which content bounds and transforms are measured (default: current time). |

### `sequence_layers`

Place layers one after another in time (like Keyframe Assistant > Sequence Layers), in the order given ('selected' = selection order). Each layer starts where the previous ends minus 'overlap'.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `overlap` | number,string |  | Overlap between consecutive layers (seconds or '10f'; default 0). |
| `startAt` | number,string |  | Start of the first layer (default: its current in point). |
| `reverse` | boolean |  | Reverse the order. |

### `stagger_layers`

Offset layers' in points step by step: layer i starts at startAt + i * offset (order as given, 'selected' = selection order).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `offset` | number,string | yes | Step between layers (seconds or '5f'). |
| `startAt` | number,string |  | In point of the first layer (default: its current in point). |
| `reverse` | boolean |  | Reverse the order. |

### `sort_layers`

Reorder layers in the stack by name, inPoint, outPoint, startTime, duration, label or type. The sorted layers form a contiguous block starting at the topmost one's index. Default: all layers by name.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers to sort (default all). |
| `by` | `name` \| `inPoint` \| `outPoint` \| `startTime` \| `duration` \| `label` \| `type` |  |  |
| `descending` | boolean |  |  |

### `select_layers`

Select layers in a composition (other layers are deselected unless deselectOthers=false).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `deselectOthers` | boolean |  | Default true. |

### `deselect_all_layers`

Deselect every layer in a composition.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |

### `set_layer_label`

Set the label color of layers: 0-16 or a name (none, red, yellow, aqua, pink, lavender, peach, sea_foam, blue, green, purple, orange, brown, fuchsia, cyan, sandstone, dark_green).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `label` | integer \| string | yes | Label index 0-16 or color name. |

### `set_layer_comment`

Set (or append to) the comment of layers. Useful for notes the AI or user can read back via list_layers detail.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `comment` | string | yes | Comment text (empty string clears). |
| `append` | boolean |  | Append on a new line instead of replacing. |

### `replace_layer_source`

Replace the source of a footage/solid/precomp layer with another project item (like Alt-drag replace), keeping effects, masks and keyframes. fixExpressions (default true) updates expressions that referenced the old source name.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `item` | string,number | yes | Project item name, 'Folder/Name' path, or item id. |
| `fixExpressions` | boolean |  | Default true. |

## Properties, keyframes & expressions

### `get_property` *(read-only)*

Read any layer property (transform, effect parameter, mask, shape, text...): value at a time (after expression), the pre-expression value when an expression exists, value type, dimensions, keyframe count and key times, expression and its error, min/max, dropdown items.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `time` | number,string |  | Time to read the value at (default: comp's current time). |

### `set_property`

Set a property's static value. If the property already has keyframes, this fails unless atTime is given; with atTime it sets (or adds) a keyframe at that time. Colors accept '#RRGGBB'; scalars fill all dimensions (Scale: 50 -> [50,50]); [x,y] on a 3D property keeps z. Source Text accepts a string or {text, fontSize, fillColor, ...}.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `value` | number \| string \| boolean \| any[] \| object | yes | Value: number (1D), array ([x,y] / [x,y,z] / color), '#RRGGBB' for colors, string or {text,...} for Source Text, {vertices,inTangents,outTangents,closed} for paths. |
| `atTime` | number,string |  | Set a keyframe at this time instead of a static value. |

### `list_properties` *(read-only)*

Property tree of a layer (or of a sub-group such as 'Effects/Glow' or 'Contents/Rectangle 1'), with name, matchName, path (usable as 'property' in other tools), value type, keyframe count and expression. Use onlyAnimated to find what is keyframed/expressioned, onlyModified to find what differs from defaults.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `path` | string \| string,number[] |  | Group to start from (default: the whole layer). |
| `depth` | integer |  | Levels to expand (default 2; 8 when a filter is used). |
| `includeValues` | boolean |  | Include current values (default false). |
| `onlyAnimated` | boolean |  | Only properties with keyframes or expressions. |
| `onlyModified` | boolean |  | Only properties changed from their default. |

### `sample_property` *(read-only)*

Read a property's value at several times (after expressions unless preExpression=true) to check an animation. Give explicit 'times', or startTime/endTime/samples (evenly spaced, default whole comp, 10 samples). Max 500.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `times` | number,string[] |  | Exact times to sample. |
| `startTime` | number,string |  | Range start (default 0). |
| `endTime` | number,string |  | Range end (default comp duration). |
| `samples` | integer |  | Number of evenly spaced samples (default 10). |
| `preExpression` | boolean |  | Read values before the expression is applied. |

### `add_keyframes`

Add (or overwrite) keyframes on any animatable property. Each key: {time, value, interpolation?, easeIn?, easeOut?}. easeIn/easeOut = {speed (units/sec, number or per-dimension array), influence (0.1-100 %)}. Returns the property's keys and the final indexes of the added keys.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | object[] | yes | Keyframes to set. |
| `interpolation` | `linear` \| `bezier` \| `hold` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `auto_bezier` \| `continuous_bezier` |  | Preset applied to every new key without its own interpolation. |

### `get_keyframes` *(read-only)*

List keyframes of a property with time, value, in/out interpolation, temporal ease (speed/influence per dimension), temporal continuous/auto-bezier, spatial tangents, spatial continuous/auto-bezier, roving, selected and label.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `limit` | integer |  | Max keys returned (default 200). |

### `update_keyframe`

Change one keyframe (picked by 1-based index or by time): new value, move it to newTime (all ease/tangent attributes are preserved; a key already at newTime is replaced), set an interpolation/ease preset, or (de)select it.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `index` | integer |  | 1-based keyframe index. |
| `time` | number,string |  | Pick the keyframe at this time instead of by index. |
| `value` | number \| string \| boolean \| any[] \| object |  | Value: number (1D), array ([x,y] / [x,y,z] / color), '#RRGGBB' for colors, string or {text,...} for Source Text, {vertices,inTangents,outTangents,closed} for paths. |
| `newTime` | number,string |  | Move the key to this time. |
| `interpolation` | `linear` \| `bezier` \| `hold` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `auto_bezier` \| `continuous_bezier` |  | Keyframe interpolation / ease preset. |
| `selected` | boolean |  |  |

### `remove_keyframes` *(destructive)*

Delete keyframes of a property: all (default), by indexes, or by time range. Removing all keys leaves the value at the current time as a static value.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |

### `set_keyframe_interpolation`

Set temporal interpolation (linear, bezier, hold) of keyframes. outType defaults to inType when only inType is given. Some properties (Source Text, checkboxes, dropdowns) only allow hold.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `inType` | `linear` \| `bezier` \| `hold` |  |  |
| `outType` | `linear` \| `bezier` \| `hold` |  |  |

### `set_keyframe_ease`

Ease keyframes with a preset (easy_ease, easy_ease_in, easy_ease_out, linear...) or custom temporal ease: inInfluence/outInfluence (0.1-100 %, default 33.33) and inSpeed/outSpeed (units per second, default 0; number or per-dimension array). Multi-dimensional non-spatial props (Scale) get one ease per dimension; spatial props use one.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `preset` | `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `linear` \| `bezier` \| `hold` \| `auto_bezier` \| `continuous_bezier` |  | Ease preset. easy_ease = both sides (F9). easy_ease_in = incoming side only (decelerate INTO the key, AE's Shift+F9). easy_ease_out = outgoing side only (accelerate OUT of the key). linear/hold/bezier set interpolation only; auto_bezier/continuous_bezier set temporal auto/continuous bezier. |
| `inInfluence` | number |  |  |
| `inSpeed` | number \| number[] |  | Incoming speed (units/sec). |
| `outInfluence` | number |  |  |
| `outSpeed` | number \| number[] |  | Outgoing speed (units/sec). |

### `set_spatial_interpolation`

Spatial (motion path) settings for spatial properties like Position/Anchor Point/effect points: type (linear = straight path, bezier, auto_bezier, continuous), continuous/autoBezier flags, custom in/out tangents (relative [x,y(,z)]), and roving (smooth speed across keys; not allowed on the first/last key).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `type` | `linear` \| `bezier` \| `auto_bezier` \| `continuous` |  |  |
| `continuous` | boolean |  |  |
| `autoBezier` | boolean |  |  |
| `inTangent` | number[] |  | Incoming spatial tangent, relative to the key. |
| `outTangent` | number[] |  | Outgoing spatial tangent, relative to the key. |
| `roving` | boolean |  |  |

### `shift_keyframes`

Move keyframes in time by an offset (seconds, or '12f' / '-12f'), keeping all ease and tangent settings.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `offset` | number,string | yes | Time offset; negative moves earlier. |

### `scale_keyframe_timing`

Stretch or compress keyframe timing around a pivot time (default: first selected key). factor 2 = twice as slow, 0.5 = twice as fast. Ease speeds are rescaled so the curves keep their shape.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `factor` | number | yes | Time scale factor. |
| `pivot` | number,string |  | Time that stays fixed (default: first affected key). |

### `copy_keyframes`

Copy keyframes (with ease, tangents, roving) from one layer's property to the same property path (or targetProperty) on other layers, optionally in another comp. Shift them with timeOffset, or paste so the first copied key lands at pasteAt. replace=true clears the target's keys first.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `keys` | `all` \| `selected` \| integer \| integer[] \| object \| object |  | Keyframes to affect: 'all' (default), 'selected', a 1-based index, an array of indexes, {start,end} time range (inclusive, either end optional), or {times:[...]} exact key times. |
| `targetLayers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers to paste onto (array of refs, or 'selected'/'all'). |
| `targetComp` | string,number |  | Comp of the target layers (default: same comp). |
| `targetProperty` | string \| string,number[] |  | Target property path (default: same as 'property'). |
| `timeOffset` | number,string |  | Shift pasted keys by this much. |
| `pasteAt` | number,string |  | Place the first copied key at this time (overrides timeOffset). |
| `replace` | boolean |  | Remove the target's existing keys first. |
| `copyExpression` | boolean |  | Also copy the source expression. |

### `animate_property`

One-call animation: keys from 'from' (default: current value at startTime) to 'to' between startTime (default current time) and endTime (or startTime + duration, default 1 s), with an ease preset (default easy_ease).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `from` | number \| string \| boolean \| any[] \| object |  | Start value (default: the value at startTime). |
| `to` | number \| string \| boolean \| any[] \| object | yes | End value. |
| `startTime` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `endTime` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `duration` | number |  | Seconds, used when endTime is omitted (default 1). |
| `ease` | `linear` \| `bezier` \| `hold` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `auto_bezier` \| `continuous_bezier` |  | Ease preset for both keys (default easy_ease). |

### `quick_animate`

Apply a ready-made animation to one or more layers. Presets: fade_in, fade_out, scale_pop (0 -> overshoot -> current scale), slide_in (comes FROM 'direction'), slide_out (leaves TOWARD 'direction'), spin (turns x 360 deg), bounce (drops in from above 'distance' px with decaying bounces), wiggle_position (wiggle expression), pulse (scale up/down, looped by default). Start defaults to the layer in-point (out-point minus duration for *_out presets). Keys respect separated position dimensions. Returns what was created per layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `layer` | integer \| string \| object |  | Single layer (alternative to 'layers'). |
| `preset` | `fade_in` \| `fade_out` \| `scale_pop` \| `slide_in` \| `slide_out` \| `spin` \| `bounce` \| `wiggle_position` \| `pulse` | yes |  |
| `duration` | number |  | Seconds (default 0.5; spin/bounce 1; pulse 0.6). |
| `start` | number,string |  | Start time of the animation. |
| `stagger` | number |  | Seconds added to the start of each successive layer. |
| `ease` | `linear` \| `bezier` \| `hold` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `auto_bezier` \| `continuous_bezier` |  | Override the preset's ease. |
| `direction` | `left` \| `right` \| `up` \| `down` |  | slide_in/slide_out direction (default left). |
| `distance` | number |  | Pixels for slide (default comp width/height) or bounce height (default 300). |
| `amount` | number |  | scale_pop/pulse overshoot % (default 10); wiggle amplitude px (default 30). |
| `frequency` | number |  | wiggle_position frequency per second (default 2). |
| `turns` | number |  | spin: number of turns, negative = counter-clockwise (default 1). |
| `loop` | boolean |  | pulse: add loopOut('cycle') (default true). |

### `set_expression`

Set an expression on any property. Returns expressionError when AE reports one (the expression is evaluated right away), and the resulting value.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `expression` | string | yes | Expression source (AE JavaScript engine). |
| `enabled` | boolean |  | Enable it (default true). |

### `remove_expression` *(destructive)*

Remove the expression from a property, or every expression on the layer with all=true.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] |  | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `all` | boolean |  | Remove all expressions on the layer. |

### `enable_expression`

Enable or disable a property's expression without deleting it. Omit 'enabled' to toggle.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `enabled` | boolean |  |  |

### `get_expressions` *(read-only)*

List every expression in a comp (or on given layers) with layer, property path, enabled state and the error AE reports. onlyErrors=true to find broken expressions.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers to scan (default: all layers in the comp). |
| `layer` | integer \| string \| object |  | Single layer to scan. |
| `onlyErrors` | boolean |  |  |

### `set_expressions_bulk`

Put the same expression on the same property path across many layers. Per-layer results include expression errors; one failing layer does not stop the rest.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `expression` | string | yes |  |
| `enabled` | boolean |  |  |

### `add_wiggle`

Add a wiggle expression to a property. axes limits it to some dimensions ('x', 'y', 'xy', 'z'; default all). Optional octaves/ampMult, a seed for a different random pattern, and a startTime/endTime window.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `frequency` | number |  | Wiggles per second (default 2). |
| `amplitude` | number |  | Max deviation in property units (default 20). |
| `axes` | string |  | 'all' (default) or letters x/y/z, e.g. 'x'. |
| `octaves` | number |  |  |
| `ampMult` | number |  |  |
| `seed` | number |  | seedRandom seed. |
| `startTime` | number,string |  | Only wiggle after this time. |
| `endTime` | number,string |  | Only wiggle before this time. |

### `add_loop`

Loop a property's keyframes with loopOut/loopIn: type cycle (default), pingpong, offset, continue. direction out (after the last key, default), in (before the first), in_out (both). numKeyframes limits the loop to the last/first N keys (0 = all); duration uses loopOutDuration/loopInDuration instead.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `type` | `cycle` \| `pingpong` \| `offset` \| `continue` |  |  |
| `direction` | `out` \| `in` \| `in_out` |  |  |
| `numKeyframes` | integer |  |  |
| `duration` | number,string |  | Loop this many seconds instead of keyframes. |

### `link_properties`

Make the target property follow a source property with a pick-whip style expression (thisComp.layer("X").transform.position, .effect("Glow")(...), ...), optionally from another comp, times a multiplier plus an offset. 1D sources feeding a multi-dimensional target fill every dimension; pick one source component with sourceDimension.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `sourceLayer` | integer \| string \| object | yes | Layer to follow. |
| `sourceProperty` | string \| string,number[] |  | Source property path (default: same as 'property'). |
| `sourceComp` | string,number |  | Comp of the source layer (default: same comp). |
| `sourceDimension` | integer |  | Use only this component of the source (0 = x). |
| `multiplier` | number |  |  |
| `offset` | number \| number[] |  |  |

### `convert_expression_to_keyframes` *(destructive)*

Bake a property's expression into keyframes: samples the expression result every stepFrames frames (default 1) over startTime..endTime (default the layer's visible range), replaces existing keys with them and removes the expression.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] | yes | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `startTime` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `endTime` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `stepFrames` | number |  | Sample every N frames (default 1). |
| `interpolation` | `linear` \| `bezier` \| `hold` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `auto_bezier` \| `continuous_bezier` |  | Interpolation for the baked keys (default AE's, usually linear). |

### `separate_dimensions`

Separate Position into X/Y(/Z) Position (separated=true, default) or join them back (false). Keyframes are converted by AE. After separating, animate 'X Position' / 'Y Position'.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `property` | string \| string,number[] |  | Default 'Position'. |
| `separated` | boolean |  |  |

## Effects & presets

### `list_available_effects` *(read-only)*

List effects installed in After Effects (built-in and third-party) with displayName, matchName and category. Filter by 'search' (matches name, matchName or category) and/or 'category'. mode='categories' returns just the category names with counts. Obsolete/uncategorized effects are hidden unless includeObsolete=true. Use the matchName with apply_effect for reliability.

| Argument | Type | Required | Description |
|---|---|---|---|
| `search` | string |  | Case-insensitive text to find in display name, matchName or category. |
| `category` | string |  | Exact category, e.g. 'Blur & Sharpen', 'Color Correction', 'Expression Controls'. |
| `mode` | `effects` \| `categories` |  | 'effects' (default) or 'categories'. |
| `includeObsolete` | boolean |  | Include obsolete and uncategorized effects (default false). |
| `limit` | integer |  | Max effects returned (default 200). |
| `offset` | integer |  | Skip this many results (paging). |

### `apply_effect`

Add an effect to one or more layers. 'effect' is a display name or matchName (case-insensitive); a unique partial name also works (e.g. 'gaussian'), otherwise the error lists close matches. Optionally rename it and set params right away. Returns the effect's params (first layer) so you can adjust them with set_effect_params. Unknown params are reported as warnings.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object \| integer \| string \| object[] \| `selected` \| `all` |  | Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'. |
| `effect` | string | yes | Effect display name ('Gaussian Blur') or matchName ('ADBE Gaussian Blur 2'). |
| `name` | string |  | New name for the effect instance (e.g. 'Main Blur'). |
| `params` | object |  | { param: value }. Keys: param display name (case/punctuation-insensitive), matchName, 1-based index, or 'Topic/Name' for params under a section header (e.g. Lumetri 'Vignette/Amount'). Values: numbers in AE scripting units (check min/max with get_effect_params; e.g. Drop Shadow Opacity is 0-255, Fill Opacity 0-1), colors '#RRGGBB', checkboxes true/false, points [x,y] in layer pixels, popups as 1-based item index, Dropdown Menu Control items by label, layer params by layer name/index (0 = none). An object {value?, time?, expression?, keyframes?:[{time,value}]} sets keyframes/expressions. |
| `enabled` | boolean |  | false = add it switched off. |

### `list_layer_effects` *(read-only)*

List the effects on a layer in stack order: index, name, matchName, enabled. includeParams=true adds every param with its current value (full=true adds matchName/type/min/max/keys/expressions). Also lists active layer styles.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `includeParams` | boolean |  | Include params and values (default false). |
| `full` | boolean |  | With includeParams: full param details. |

### `get_effect_params` *(read-only)*

Every param of one effect: index, name, matchName, value, valueType, min/max, dropdown items, number of keyframes and expression. Use it before set_effect_params to learn exact names and value ranges.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object | yes | Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2'). |

### `set_effect_params`

Set one or more params of an effect on a layer. With 'time' each value becomes a keyframe at that time; params that are already animated get a keyframe at the current time. Per-param objects can set expressions or several keyframes. Returns the new values; problems are listed in 'warnings' (strict=true makes them errors).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object | yes | Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2'). |
| `params` | object | yes | { param: value }. Keys: param display name (case/punctuation-insensitive), matchName, 1-based index, or 'Topic/Name' for params under a section header (e.g. Lumetri 'Vignette/Amount'). Values: numbers in AE scripting units (check min/max with get_effect_params; e.g. Drop Shadow Opacity is 0-255, Fill Opacity 0-1), colors '#RRGGBB', checkboxes true/false, points [x,y] in layer pixels, popups as 1-based item index, Dropdown Menu Control items by label, layer params by layer name/index (0 = none). An object {value?, time?, expression?, keyframes?:[{time,value}]} sets keyframes/expressions. |
| `time` | number,string |  | Set values as keyframes at this time (seconds, '12f' or timecode). |
| `strict` | boolean |  | Fail on the first unknown/invalid param instead of warning. |

### `remove_effect` *(destructive)*

Delete effect(s) from one or more layers: by index/name/matchName (or an array of them), or all=true to clear every effect.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object \| integer \| string \| object[] \| `selected` \| `all` |  | Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'. |
| `effect` | integer \| string \| object \| integer \| string \| object[] |  | Effect(s) to delete (index, name or matchName). |
| `all` | boolean |  | Remove every effect on the layer(s). |

### `toggle_effect`

Switch effect(s) on or off (the fx eye). Omit 'enabled' to flip the current state; omit 'effect' to apply to all effects on the layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object \| integer \| string \| object[] |  | Effect(s); omit for all. |
| `enabled` | boolean |  | true = on, false = off, omitted = toggle. |

### `rename_effect`

Rename an effect instance on a layer (useful for expression controls: effect("Name")).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object | yes | Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2'). |
| `newName` | string | yes | New effect name. |

### `reorder_effect`

Move an effect to another position in the layer's effect stack (1 = top, rendered first). Returns the new order.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object | yes | Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2'). |
| `moveTo` | integer | yes | New 1-based position. |

### `duplicate_effect`

Duplicate an effect on the same layer (with its values, keyframes and expressions). Optionally rename the copy or make several copies.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `effect` | integer \| string \| object | yes | Effect on the layer: 1-based index in the Effects stack, effect name (as renamed), or matchName (e.g. 'ADBE Glo2'). |
| `newName` | string |  | Name for the copy (numbered when count > 1). |
| `count` | integer |  | Number of copies (default 1, max 50). |

### `copy_effects`

Copy all (or selected) effects from one layer to other layers, recreating each effect by matchName and copying param values, keyframes (with interpolation/ease) and expressions. Source may be in another comp ('fromComp'). replace=true first removes the targets' existing effects. Curves/gradient-type custom values cannot be copied by script and are listed as skipped.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `fromLayer` | integer \| string \| object | yes | Source layer (in 'fromComp' if given, else in 'comp'). |
| `toLayers` | integer \| string \| object[] \| `selected` \| `all` |  | Target layers in 'comp': array of refs, 'selected' or 'all'. |
| `fromComp` | string,number |  | Comp of the source layer (default: same as 'comp'). |
| `effects` | integer \| string \| object[] \| string |  | Effects to copy (default all). |
| `keyframes` | boolean |  | Copy keyframes (default true); false copies the value at the first key. |
| `expressions` | boolean |  | Copy expressions (default true). |
| `replace` | boolean |  | Remove the targets' existing effects first (default false). |

### `list_presets` *(read-only)*

Scan After Effects' built-in Presets folder and the user's 'User Presets' folder for .ffx animation presets, grouped by category folder (user presets are prefixed 'user:'). Filter with 'search' (matches folder/name) or 'category' (folder prefix, e.g. 'Text/Animate In'). Pass '<category>/<name>' to apply_preset.

| Argument | Type | Required | Description |
|---|---|---|---|
| `search` | string |  | Case-insensitive text to find in 'category/name'. |
| `category` | string |  | Folder prefix, e.g. 'Text', 'Transitions - Wipes', 'Backgrounds'. |
| `source` | `all` \| `builtin` \| `user` |  | Which folders to scan (default all). |
| `limit` | integer |  | Max presets returned (default 400). |

### `apply_preset`

Apply an animation preset (.ffx) to layer(s). 'preset' is an absolute .ffx path, a '<category>/<name>' path from list_presets (e.g. 'Text/Animate In/Fade Up Characters'), or a unique preset name. Opens the comp in the viewer and selects each target layer while applying (AE requires this), then restores the previous selection. Returns the effects added.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object \| integer \| string \| object[] \| `selected` \| `all` |  | Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'. |
| `preset` | string | yes | Preset path ('Category/Sub/Name' or absolute .ffx) or unique name. |

### `apply_quick_effect`

One-call looks with sensible defaults, built from built-in effects (by matchName, so it works in any AE language): drop_shadow, glow, gaussian_blur, directional_blur, vignette (CC Vignette, Lumetri fallback), color_grade (Lumetri; shortcuts exposure/contrast/saturation/temperature/tint), black_and_white, tint, fill_color, stroke_outline (Stroke effect: draws along masks), noise_grain (Add Grain, Noise fallback), glitch (Wave Warp + Displacement Map), light_rays (CC Light Rays), radial_blur, turbulent_displace, echo, motion_tile, chromatic_aberration (Offset + Set Channels red/cyan split; params.amount = pixels). 'params' overrides any param of the recipe's effects by name ('Effect Name/Param' to target one). Returns the effects added with their values.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object \| integer \| string \| object[] \| `selected` \| `all` |  | Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'. |
| `recipe` | `drop_shadow` \| `glow` \| `gaussian_blur` \| `directional_blur` \| `vignette` \| `color_grade` \| `black_and_white` \| `tint` \| `fill_color` \| `stroke_outline` \| `noise_grain` \| `glitch` \| `light_rays` \| `radial_blur` \| `turbulent_displace` \| `echo` \| `motion_tile` \| `chromatic_aberration` | yes | Recipe name. |
| `params` | object |  | { param: value }. Keys: param display name (case/punctuation-insensitive), matchName, 1-based index, or 'Topic/Name' for params under a section header (e.g. Lumetri 'Vignette/Amount'). Values: numbers in AE scripting units (check min/max with get_effect_params; e.g. Drop Shadow Opacity is 0-255, Fill Opacity 0-1), colors '#RRGGBB', checkboxes true/false, points [x,y] in layer pixels, popups as 1-based item index, Dropdown Menu Control items by label, layer params by layer name/index (0 = none). An object {value?, time?, expression?, keyframes?:[{time,value}]} sets keyframes/expressions. |

### `create_expression_controls`

Add expression control effects (Slider, Angle, Checkbox, Color, Point, 3D Point, Layer, Dropdown Menu) to a layer - often a null used as a rig controller - with names and initial values. Returns each control and a ready expression reference, e.g. thisComp.layer("Ctrl").effect("Speed")(1).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `controls` | object[] | yes | Controls to add, in order. |

### `add_layer_style`

Add a Photoshop-style layer style (Layer > Layer Styles) to layer(s): drop_shadow, inner_shadow, outer_glow, inner_glow, bevel_emboss, satin, color_overlay, gradient_overlay, stroke - then optionally set its params (e.g. {Color:'#ff0000', Size: 10, Opacity: 75, Distance: 8}). Uses the menu command, so it opens the comp in the viewer and selects the layer(s) temporarily. If the style already exists only the params are set. Stroke here outlines the layer's alpha (no mask needed).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object \| integer \| string \| object[] \| `selected` \| `all` |  | Target layer(s): one ref, an array of refs, 'selected' (default) or 'all'. |
| `style` | `drop_shadow` \| `inner_shadow` \| `outer_glow` \| `inner_glow` \| `bevel_emboss` \| `satin` \| `color_overlay` \| `gradient_overlay` \| `stroke` | yes | Layer style. |
| `params` | object |  | { param: value }. Keys: param display name (case/punctuation-insensitive), matchName, 1-based index, or 'Topic/Name' for params under a section header (e.g. Lumetri 'Vignette/Amount'). Values: numbers in AE scripting units (check min/max with get_effect_params; e.g. Drop Shadow Opacity is 0-255, Fill Opacity 0-1), colors '#RRGGBB', checkboxes true/false, points [x,y] in layer pixels, popups as 1-based item index, Dropdown Menu Control items by label, layer params by layer name/index (0 = none). An object {value?, time?, expression?, keyframes?:[{time,value}]} sets keyframes/expressions. |

### `get_layer_styles` *(read-only)*

List the layer styles active on a layer, with their params and values (includeParams=false for names only).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `includeParams` | boolean |  | Include params (default true). |

## Text

### `create_text_layer`

Create a point text layer with optional style. By default the anchor point is moved to the text's visual center (centerAnchor) and the layer is placed at the comp center, so 'position' is where the middle of the text lands. Newlines in text become paragraph breaks. Returns the layer, a compact text summary and the text bounds (layer space).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `text` | string | yes | Text content. '\n' = new paragraph. |
| `position` | number[] |  | [x, y] in comp pixels (default comp center). |
| `style` | object |  | Text style. Only the fields you pass are changed. |
| `centerAnchor` | boolean |  | Move anchor to the visual center of the text (default true). false = AE default (baseline). |
| `name` | string |  | Layer name (default: the text). |

### `create_paragraph_text`

Create a paragraph text layer: text wraps inside a box of boxSize [w, h]. The box is centered on the layer origin, so 'position' (default comp center) is the box center. Same style fields as create_text_layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `text` | string | yes | Text content. '\n' = new paragraph. |
| `boxSize` | number[] | yes | [width, height] of the text box in px. |
| `position` | number[] |  | [x, y] of the box center in comp pixels (default comp center). |
| `style` | object |  | Text style. Only the fields you pass are changed. |
| `verticalAlignment` | `top` \| `center` \| `bottom` \| `justify` |  | Vertical alignment inside the box (AE 24.6+). |
| `name` | string |  | Layer name. |

### `set_text_content`

Change the text of a text layer, keeping its style. With 'time' a Source Text keyframe is set (hold keyframe) at that time. If Source Text is already keyframed and no time is given, a keyframe is set at the comp's current time.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `text` | string | yes | New text. '\n' = new paragraph. |
| `time` | number,string |  | Optional: set as a Source Text keyframe at this time. |

### `set_text_style`

Change style fields (font, size, colors, stroke, tracking, leading, justification, caps, faux bold/italic, indents...) on one or more text layers. Optional 'range' {start, end} styles only those characters (0-based, end exclusive; needs AE 24.3+). If Source Text is keyframed, every keyframe is updated unless 'time' targets one keyframe.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Text layers to change: array of refs, or 'selected' / 'all' (all must be text layers). |
| `layer` | integer \| string \| object |  | Single text layer (alternative to 'layers'). |
| `style` | object | yes | Text style. Only the fields you pass are changed. |
| `range` | object |  | Style only this character range (AE 24.3+). |
| `time` | number,string |  | Optional: write the style into a Source Text keyframe at this time. |

### `get_text_info` *(read-only)*

Full information about a text layer: the complete text document (font, size, colors, leading, tracking, box size, paragraph and line counts...), bounds (sourceRectAtTime, layer space), Source Text keyframes, all text animators with their properties and selectors, path options and more options. styleRuns=true adds per-character style runs (AE 24.3+).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `time` | number,string |  | Time to sample (default comp current time). |
| `styleRuns` | boolean |  | Include runs of identical character styles (font/size/colors). |

### `list_fonts` *(read-only)*

List installed fonts (AE 24+) as {family, style, postScriptName}. Filter with 'search' (matches family, style, PostScript or full name, case/space-insensitive) or exact 'family'. familiesOnly=true returns one entry per family with its styles. Use postScriptName as style.font.

| Argument | Type | Required | Description |
|---|---|---|---|
| `search` | string |  | Substring filter, e.g. 'mont' or 'bold'. |
| `family` | string |  | Exact family name, e.g. 'Montserrat'. |
| `familiesOnly` | boolean |  | Group results by family. |
| `limit` | integer |  | Max results (default 100). |
| `offset` | integer |  | Skip this many results (paging). |

### `find_font` *(read-only)*

Find the best installed font for a description like 'Montserrat Bold', 'Arial Italic', 'Roboto' (Regular preferred when no style) or a PostScript name. Returns best {family, style, postScriptName, score}, alternatives, found (good match) and exact flags.

| Argument | Type | Required | Description |
|---|---|---|---|
| `query` | string |  | Font description, e.g. 'Montserrat Bold'. |
| `family` | string |  | Family (alternative to query). |
| `style` | string |  | Style, used with family, e.g. 'SemiBold Italic'. |
| `limit` | integer |  | Number of candidates returned (default 6). |

### `add_text_animator`

Add a text animator (per-character animation) to a text layer. 'properties' maps animator properties to values: position [x,y], anchorPoint, scale (number or [x,y] %), rotation, skew, skewAxis, opacity (0-100), fillColor, strokeColor, strokeWidth, tracking, blur (number or [x,y]), lineSpacing, characterOffset, fillOpacity, fillHue... Values are applied to the characters chosen by the selector (default: one range selector over all text). Each value may be {keys:[{time,value}]}. 'animate' keyframes a selector setting from->to (classic reveal: shape ramp_up + offset -100 -> 100). Returns the animator with property paths usable by generic keyframe tools.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `name` | string |  | Animator name (default 'Animator N'). |
| `properties` | object | yes | Animator properties and their values, e.g. {opacity: 0, position: [0, 40]}. |
| `selector` | object |  | Selector settings. Values may also be {keys:[{time,value}]} only via the animate option. |
| `animate` | object \| object[] |  | Keyframe selector settings over time. |

### `add_wiggly_selector`

Add a Wiggly Selector to an existing text animator (default: the last one) so its properties wiggle randomly per character.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `animator` | integer \| string |  | Animator index (1-based) or name. Default: last animator. |
| `maxAmount` | number |  | Max amount % (default 100). |
| `minAmount` | number |  | Min amount % (default -100). |
| `wigglesPerSecond` | number |  | Wiggles per second (default 2). |
| `correlation` | number |  | Correlation % between characters (default 50; 100 = all move together). |
| `basedOn` | `characters` \| `characters_excluding_spaces` \| `words` \| `lines` |  |  |
| `mode` | `add` \| `subtract` \| `intersect` \| `min` \| `max` \| `difference` |  |  |
| `temporalPhase` | number |  | Temporal phase (degrees). |
| `spatialPhase` | number |  | Spatial phase (degrees). |
| `lockDimensions` | boolean |  | Wiggle all dimensions by the same amount. |
| `seed` | integer |  | Random seed. |
| `name` | string |  | Selector name. |

### `animate_text_preset`

One-call text animation built from animators: typewriter, fade_in_by_character, fade_in_by_word, slide_up_by_word, scale_in_by_character, tracking_in, blur_in, random_fade, wave (looping expression selector). 'amount' tunes the effect: slide distance px (60), start scale % (0), blur px (30), tracking (40), wave amplitude px (20). Returns the created animator(s).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `preset` | `typewriter` \| `fade_in_by_character` \| `fade_in_by_word` \| `slide_up_by_word` \| `scale_in_by_character` \| `tracking_in` \| `blur_in` \| `random_fade` \| `wave` | yes |  |
| `startTime` | number,string |  | When the animation starts (default: layer in point). |
| `duration` | number,string |  | Animation length (default 1 s; typewriter 2 s). Ignored by wave. |
| `ease` | `linear` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` \| `hold` |  | Ease of the reveal keyframes (default linear; tracking_in easy_ease_in). |
| `basedOn` | `characters` \| `characters_excluding_spaces` \| `words` \| `lines` |  | Override what is animated (characters / words / lines). |
| `amount` | number |  | Preset strength (see description). |
| `frequency` | number |  | wave: cycles per second (default 1). |
| `spread` | number |  | wave: phase step per character in radians (default 0.5). |
| `seed` | integer |  | random_fade: random seed. |
| `replaceExisting` | boolean |  | Remove the layer's existing text animators first. |
| `name` | string |  | Animator name (default 'MCP <preset>'). |

### `set_source_text_keyframes`

Change the text over time: sets Source Text hold keyframes [{time, text, style?}] (e.g. a counter or word swap). Each key keeps the style present at that time unless 'style' is given. clearExisting removes old Source Text keyframes first.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `keys` | object[] | yes | Keyframes in any order. |
| `clearExisting` | boolean |  | Delete existing Source Text keyframes first. |

### `replace_text`

Find and replace in text layers of one comp (comp given) or every comp in the project (comp omitted). Literal by default; regex=true enables JavaScript regex with $1 groups. Updates every Source Text keyframe. dryRun=true only reports matches.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Comp name/id to search. Omit to search ALL comps in the project. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Optional: only these layers (comp required). |
| `find` | string | yes | Text (or regex pattern) to find. |
| `replace` | string |  | Replacement (default ''). With regex, $1.. refer to groups. |
| `regex` | boolean |  | Treat 'find' as a regex. |
| `caseSensitive` | boolean |  | Case-sensitive match (default true). |
| `dryRun` | boolean |  | Report what would change without changing anything. |

### `text_to_shapes` *(destructive)*

Run AE's 'Create Shapes from Text' on one text layer: opens the comp in the viewer, selects only that layer and runs the menu command. Returns the new shape layer(s); the text layer is hidden (or deleted with deleteTextLayer).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `name` | string |  | Name for the new shape layer. |
| `deleteTextLayer` | boolean |  | Delete the source text layer afterwards (default false: AE just hides it). |

### `set_text_path`

Make text follow a mask path of the same layer (Path Options). Either use an existing mask ('mask' index/name), or create one with 'shape': circle (radius, center), ellipse (size [w,h]), arc (radius, startAngle/endAngle in degrees, 0 = 12 o'clock, clockwise; text sits on top of the arc), line (points [[x,y],[x,y]]) or custom (points + tangents). Coordinates are in layer space; center defaults to the anchor point. Created masks use mode None so they don't cut the text. remove=true detaches the path.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `mask` | integer \| string |  | Existing mask index (1-based) or name. Default: last mask. |
| `shape` | `circle` \| `ellipse` \| `arc` \| `line` \| `custom` |  | Create a new mask of this shape. |
| `radius` | number |  | circle/arc radius in px. |
| `size` | number[] |  | ellipse [width, height]. |
| `center` | number[] |  | Circle/ellipse center (arc: center of the arc's top) in layer space. Default: anchor point. |
| `startAngle` | number |  | Degrees, 0 = top, clockwise. circle/ellipse start point (default 270 = left); arc start (default -60). |
| `endAngle` | number |  | arc end angle (default 60). |
| `points` | number[][] |  | line/custom vertices in layer space. |
| `inTangents` | number[][] |  | custom: in tangents. |
| `outTangents` | number[][] |  | custom: out tangents. |
| `closed` | boolean |  | custom: closed path. |
| `maskName` | string |  | Name for the created mask. |
| `maskModeNone` | boolean |  | Set an existing mask's mode to None (default true). |
| `reverse` | boolean |  | Reverse path. |
| `perpendicular` | boolean |  | Characters perpendicular to the path (default true). |
| `forceAlignment` | boolean |  | Spread text between first and last margin. |
| `firstMargin` | number |  | Offset of the text start along the path (px). |
| `lastMargin` | number |  | Offset of the text end (px). |
| `remove` | boolean |  | Detach text from any path (Path = None). |

### `set_text_box` *(destructive)*

Resize a paragraph text box (boxSize, boxPosition = top-left in layer space), set vertical alignment / auto-fit (AE 24.6+), or convert point text <-> paragraph text (mode). AE cannot convert in place, so conversion re-creates the layer and copies style, transform, masks, effects, path/more options and animators (Source Text keyframes are not copied); the new layer replaces the old one (keepOriginal keeps it hidden).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `mode` | `box` \| `point` |  | Target type (default: box if boxSize is given, else the current type). |
| `boxSize` | number[] |  | [width, height] in px. |
| `boxPosition` | number[] |  | Top-left of the box in layer space. |
| `verticalAlignment` | `top` \| `center` \| `bottom` \| `justify` |  |  |
| `autoFit` | `none` \| `height_cursor` \| `height_baseline` \| `height_precise_bounds` |  | Box auto-fit height policy. |
| `insetSpacing` | number |  | Inner padding of the box (px). |
| `keepOriginal` | boolean |  | On conversion, keep the original layer (disabled) instead of deleting it. |

### `remove_text_animator` *(destructive)*

Delete one text animator (by 1-based index or name) or all animators ('all') from a text layer.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `animator` | integer \| string | yes | Animator index, name, or 'all'. |

### `set_text_more_options`

Set a text layer's More Options: anchorPointGrouping (character/word/line/all - what each animator transform pivots around), groupingAlignment [x%, y%] (e.g. [0,-50] pivots around the vertical center of each character), fillAndStroke order, and perCharacter3D (enables per-character 3D, needed for rotationX/Y animators).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `anchorPointGrouping` | `character` \| `word` \| `line` \| `all` |  |  |
| `groupingAlignment` | number[] |  | [x, y] in percent of the character/word/line size. |
| `fillAndStroke` | `per_character_palette` \| `all_fills_over_all_strokes` \| `all_strokes_over_all_fills` |  |  |
| `perCharacter3D` | boolean |  | Enable per-character 3D (also makes the layer 3D). |

### `fit_text_to_width`

Scale the font size so the text's bounds fit 'width' and/or 'height' (px, layer space; scale is ignored). Works on static (non-keyframed) text; mixed sizes become one size. Optionally re-centers the anchor point.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Text layer: 1-based index, name, or {id}. |
| `width` | number |  | Target width in px. |
| `height` | number |  | Target height in px (the smaller fit wins when both are given). |
| `minFontSize` | number |  | Lower limit (default 1). |
| `maxFontSize` | number |  | Upper limit (default 2000). |
| `centerAnchor` | boolean |  | Re-center the anchor point afterwards. |

## Shapes & masks

### `create_shape_layer`

Create a new shape layer in a comp, optionally with shapes added immediately (each shape in its own Vector Group with its own fill/stroke, same spec as add_shape). The layer's origin starts at the comp center, so shape positions are relative to it. Returns the layer and each shape's groupPath for later edits.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Layer name (default 'Shape Layer N'). |
| `position` | number[] |  | Layer position in comp pixels (default comp center). |
| `shapes` | object[] |  | Shapes to add, e.g. [{type:'rect', size:[200,100], fill:'#ff0000'}]. |

### `add_shape`

Add a parametric rectangle, ellipse, star or polygon, or a free-form bezier path, to a shape layer. The shape gets its own Vector Group (path + stroke + fill; stroke drawn above fill). Default fill is white unless only a stroke is given. Returns groupPath (use with add_fill/add_stroke/add_shape_modifier/set_shape_path) and the AE propertyPath for generic property tools.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Existing group to add the new shape group INTO (default: Contents root). |
| `type` | `rect` \| `ellipse` \| `star` \| `polygon` \| `path` | yes | Shape kind. |
| `groupName` | string |  | Name of the new Vector Group (default: the type, made unique, e.g. 'Rect 2'). |
| `size` | number \| number[] |  | rect/ellipse: [w,h] or number px (default 100). star/polygon: diameter when outerRadius is omitted. |
| `position` | number[] |  | Center of the shape in layer coordinates relative to the layer origin (stored as the group's Transform Position). Default [0,0]. |
| `roundness` | number |  | rect: corner radius px. polygon/star: outer roundness %. |
| `points` | number |  | star/polygon: number of points/sides (default 5 star, 6 polygon). |
| `outerRadius` | number |  | star/polygon outer radius px (default size/2 or 50). |
| `innerRadius` | number |  | star inner radius px (default outerRadius/2). |
| `rotation` | number |  | star/polygon rotation in degrees. |
| `innerRoundness` | number |  | star inner roundness %. |
| `outerRoundness` | number |  | star/polygon outer roundness %. |
| `vertices` | number[][] |  | Path points [[x,y],...] (type 'path'). Coordinates relative to the group origin. |
| `inTangents` | number[][] |  | Incoming bezier handles per vertex, RELATIVE to each vertex. Default all [0,0] (straight lines). |
| `outTangents` | number[][] |  | Outgoing bezier handles per vertex, relative to each vertex. Default all [0,0]. |
| `closed` | boolean |  | Closed path (default true). |
| `fill` | string \| number[] \| boolean \| string |  | Fill color. Default: white when no stroke is given; no fill when only a stroke is given. false/'none' = no fill. |
| `fillOpacity` | number |  | Fill opacity 0-100. |
| `fillRule` | `nonzero` \| `evenodd` |  | Fill rule for overlapping paths / holes (default nonzero). |
| `stroke` | string \| number[] \| boolean \| string |  | Stroke color (omit for no stroke). |
| `strokeWidth` | number |  | Stroke width px (default 2). |
| `strokeOpacity` | number |  | Stroke opacity 0-100. |
| `lineCap` | `butt` \| `round` \| `projecting` |  | Stroke line cap. |
| `lineJoin` | `miter` \| `round` \| `bevel` |  | Stroke line join. |
| `dashes` | number[] |  | Stroke dash pattern [dash, gap, dash, gap, ...] px (max 6 values). |
| `groupRotation` | number |  | Rotation of the whole group in degrees (group Transform). |
| `groupOpacity` | number |  | Opacity of the whole group 0-100. |

### `add_shape_group`

Add an empty Vector Group (for organizing / shared transforms) to a shape layer's Contents or inside another group. Then add shapes into it with add_shape groupPath='<name>', and fills/strokes/modifiers that apply to everything inside.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Parent group (default: Contents root). |
| `name` | string |  | Group name (default 'Group', made unique). |
| `position` | number[] |  | Group position (layer coordinates relative to the layer origin). |
| `anchorPoint` | number[] |  | Group anchor point. |
| `scale` | number[] |  | Group scale [x,y] %. |
| `rotation` | number |  | Group rotation degrees. |
| `opacity` | number |  | Group opacity 0-100. |

### `add_fill`

Add a solid Fill to a shape group (or the Contents root, where it fills every path above it that has no own fill). Items are appended at the bottom of the group, so it renders below existing fills/strokes in that group.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Shape group path inside the layer's Contents: '/'-separated Vector Group names (or 1-based indexes), e.g. 'Logo' or 'Logo/Circle'. Omit or '' for the Contents root. A leading 'Contents/' is accepted. Use list_shape_contents to see names. |
| `color` | string \| number[] |  | Fill color (default white). |
| `opacity` | number |  | Opacity 0-100. |
| `fillRule` | `nonzero` \| `evenodd` |  | Fill rule for overlapping paths / holes (default nonzero). |
| `composite` | `below` \| `above` |  | Composite: below previous (default) or above previous in the same group. |
| `name` | string |  | Name for the fill item. |

### `add_stroke`

Add a Stroke to a shape group (or Contents root): color, width, opacity, line cap/join, miter limit and dashes.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Shape group path inside the layer's Contents: '/'-separated Vector Group names (or 1-based indexes), e.g. 'Logo' or 'Logo/Circle'. Omit or '' for the Contents root. A leading 'Contents/' is accepted. Use list_shape_contents to see names. |
| `color` | string \| number[] |  | Stroke color (default white). |
| `width` | number |  | Stroke width px (default 2). |
| `opacity` | number |  | Opacity 0-100. |
| `lineCap` | `butt` \| `round` \| `projecting` |  | Stroke line cap. |
| `lineJoin` | `miter` \| `round` \| `bevel` |  | Stroke line join. |
| `miterLimit` | number |  | Miter limit (default 4). |
| `dashes` | number[] |  | Dash pattern [dash, gap, dash, gap, ...] in px (max 6 values). |
| `dashOffset` | number |  | Dash offset px (only with dashes). |
| `composite` | `below` \| `above` |  | Composite order in the group. |
| `name` | string |  | Name for the stroke item. |

### `add_gradient_fill`

Add a Gradient Fill (or Gradient Stroke with asStroke=true) to a shape group: linear/radial type, start/end points, highlight, opacity. LIMITATION: After Effects scripting cannot set gradient color stops (the Colors property is not scriptable and rejects expressions), so the gradient keeps AE's default white-to-black ramp; 'colors' is accepted but reported as not applied (colorsApplied=false). Edit colors in the AE UI, or use add_fill for a solid color.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Shape group path inside the layer's Contents: '/'-separated Vector Group names (or 1-based indexes), e.g. 'Logo' or 'Logo/Circle'. Omit or '' for the Contents root. A leading 'Contents/' is accepted. Use list_shape_contents to see names. |
| `type` | `linear` \| `radial` |  | Gradient type (default linear). |
| `startPoint` | number[] |  | Start point in group coordinates (default [0,0]). |
| `endPoint` | number[] |  | End point in group coordinates (default [100,0]). |
| `colors` | object[] |  | Desired color stops (NOT applied: AE scripting limitation, see description). |
| `highlightLength` | number |  | Radial highlight length %. |
| `highlightAngle` | number |  | Radial highlight angle degrees. |
| `opacity` | number |  | Opacity 0-100. |
| `fillRule` | `nonzero` \| `evenodd` |  | Fill rule for overlapping paths / holes (default nonzero). |
| `asStroke` | boolean |  | Create a Gradient Stroke instead of a Gradient Fill. |
| `width` | number |  | Gradient stroke width px (asStroke only). |
| `lineCap` | `butt` \| `round` \| `projecting` |  | Stroke line cap. |
| `lineJoin` | `miter` \| `round` \| `bevel` |  | Stroke line join. |
| `name` | string |  | Name for the item. |

### `add_shape_modifier`

Add a path operator to a shape group (or the Contents root, affecting all paths above it): trim_paths (start,end %, offset deg, trimMultiple), repeater (copies, offset, position, scale, rotation, anchorPoint, startOpacity, endOpacity, composite), offset_paths (amount, lineJoin, miterLimit, copies, copyOffset), round_corners (radius), merge_paths (mode), wiggle_paths (size, detail, points, wigglesPerSecond, correlation, temporalPhase, spatialPhase, randomSeed), zig_zag (size, ridgesPerSegment, points), twist (angle, center), pucker_bloat (amount, -100..100). Only the arguments that apply to the chosen type are used. 'properties' sets any other sub-property by name/matchName.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Shape group path inside the layer's Contents: '/'-separated Vector Group names (or 1-based indexes), e.g. 'Logo' or 'Logo/Circle'. Omit or '' for the Contents root. A leading 'Contents/' is accepted. Use list_shape_contents to see names. |
| `type` | `trim_paths` \| `repeater` \| `offset_paths` \| `round_corners` \| `merge_paths` \| `wiggle_paths` \| `zig_zag` \| `twist` \| `pucker_bloat` | yes | Modifier kind. |
| `name` | string |  | Name for the modifier item. |
| `start` | number |  | trim_paths start %. |
| `end` | number |  | trim_paths end %. |
| `offset` | number |  | trim_paths: offset degrees. repeater: offset (copies). |
| `trimMultiple` | `simultaneously` \| `individually` |  | trim_paths: how multiple shapes are trimmed. |
| `copies` | number |  | repeater / offset_paths copies. |
| `composite` | `below` \| `above` |  | repeater composite. |
| `position` | number[] |  | repeater transform position offset per copy. |
| `anchorPoint` | number[] |  | repeater transform anchor. |
| `scale` | number[] |  | repeater transform scale % per copy. |
| `rotation` | number |  | repeater transform rotation per copy (degrees). |
| `startOpacity` | number |  | repeater start opacity %. |
| `endOpacity` | number |  | repeater end opacity %. |
| `amount` | number |  | offset_paths amount px / pucker_bloat amount %. |
| `lineJoin` | `miter` \| `round` \| `bevel` |  | offset_paths line join. |
| `miterLimit` | number |  | offset_paths miter limit. |
| `copyOffset` | number |  | offset_paths copy offset. |
| `radius` | number |  | round_corners radius px. |
| `mode` | `merge` \| `add` \| `subtract` \| `intersect` \| `exclude_intersections` |  | merge_paths mode. |
| `size` | number |  | wiggle_paths / zig_zag size px. |
| `detail` | number |  | wiggle_paths detail (segments). |
| `ridgesPerSegment` | number |  | zig_zag ridges per segment. |
| `points` | `corner` \| `smooth` |  | wiggle_paths / zig_zag point type. |
| `wigglesPerSecond` | number |  | wiggle_paths wiggles/second. |
| `correlation` | number |  | wiggle_paths correlation %. |
| `temporalPhase` | number |  | wiggle_paths temporal phase. |
| `spatialPhase` | number |  | wiggle_paths spatial phase. |
| `randomSeed` | number |  | wiggle_paths random seed. |
| `angle` | number |  | twist angle degrees. |
| `center` | number[] |  | twist center. |
| `properties` | object |  | Extra sub-properties {name or matchName: value}. |

### `list_shape_contents` *(read-only)*

Tree of a shape layer's Contents (or one group): groups with transform and groupPath, paths (vertex count), rect/ellipse/star parameters, fills/strokes (hex color, width, opacity), gradients and modifiers with key values. detail=true adds path vertices.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Only list this group (default: whole Contents). |
| `depth` | integer |  | Group nesting levels to expand (default 20). |
| `detail` | boolean |  | Include path vertices/tangents. |

### `set_shape_path`

Replace the vertices of a free-form path in a shape group (the first Path item in groupPath, or pathName). With 'time' it sets a keyframe (call twice with different times to animate/morph); if the path is already animated it keys at the comp's current time.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Group containing the path (e.g. 'Path' or 'Logo/Path 1'). |
| `pathName` | string,number |  | Path item name or index inside the group (default: first Path). |
| `vertices` | number[][] | yes | New points [[x,y],...] relative to the group origin. |
| `inTangents` | number[][] |  | Incoming bezier handles per vertex, RELATIVE to each vertex. Default all [0,0] (straight lines). |
| `outTangents` | number[][] |  | Outgoing bezier handles per vertex, relative to each vertex. Default all [0,0]. |
| `closed` | boolean |  | Closed path (default true). |
| `time` | number,string |  | Set a keyframe at this time instead of a static value. |

### `create_shape_from_svg`

Convert SVG into editable shape-layer paths. 'svg' may be a path 'd' string (M L H V C S Q T A Z, absolute and relative; arcs are converted to beziers) or a full <svg> snippet: every <path>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, <line> is imported (one group per element, subpaths as separate paths in that group), with fill/stroke/stroke-width/fill-rule/opacity from attributes or style (inherited from <svg>/<g>) and transform attributes applied. <defs>, <use>, text, images and gradients are skipped (gradient fills become gray). Creates a new shape layer unless 'layer' is given. By default the artwork is centered on the layer origin (new layer = comp center); center=false keeps SVG coordinates (new layer placed at [0,0] so SVG units = comp pixels).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `svg` | string | yes | SVG path data ('M10 10 L 90 10 ...') or SVG markup ('<svg ...><path d=.../></svg>'). |
| `layer` | integer \| string \| object |  | Existing shape layer to add to (default: create a new one). |
| `name` | string |  | Name of the new layer (default 'SVG Shape'). |
| `groupPath` | string \| string,number[] |  | Group to add into (existing layer only). |
| `groupName` | string |  | Name of the created group (default 'SVG'). |
| `scale` | number \| number[] |  | Scale factor for SVG units (default 1). |
| `fitSize` | number |  | Scale uniformly so the longest side of the artwork is this many px (overrides scale). |
| `center` | boolean |  | Center the artwork's bounding box on the group origin (default true). |
| `position` | number[] |  | Position of the created group (layer coordinates relative to the layer origin). |
| `fill` | string \| number[] \| boolean \| string |  | Override fill color for all elements (false/'none' = no fill). Path-data input defaults to white. |
| `stroke` | string \| number[] \| boolean \| string |  | Override stroke color for all elements. |
| `strokeWidth` | number |  | Override stroke width px. |
| `fillRule` | `nonzero` \| `evenodd` |  | Override fill rule. |
| `currentColor` | string \| number[] |  | Color used for 'currentColor' (default white), e.g. for icon sets. |

### `draw_on_animation`

Convenience: add (or reuse) a Trim Paths in a shape group / Contents root and keyframe its End from 0 to 100 % over 'duration' so strokes draw on. property='start' animates Start instead (wipe-off); reverse swaps from/to. Existing keys on that property are replaced.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `groupPath` | string \| string,number[] |  | Group to trim (default Contents root = whole layer). |
| `startTime` | number,string |  | When the animation starts (default layer in-point). |
| `duration` | number,string |  | Animation length (default 1 s). |
| `ease` | `linear` \| `easy_ease` \| `easy_ease_in` \| `easy_ease_out` |  | Easing (default easy_ease). |
| `influence` | number |  | Ease influence % (default 33.3; 60-80 = stronger ease). |
| `property` | `end` \| `start` |  | Trim property to animate (default end). |
| `from` | number |  | Start value % (default 0). |
| `to` | number |  | End value % (default 100). |
| `reverse` | boolean |  | Swap from/to (un-draw). |
| `newTrim` | boolean |  | Always add a new Trim Paths instead of reusing an existing one in the group. |

### `delete_shape_content` *(destructive)*

Delete one item (group, path, fill, stroke, modifier...) from a shape layer's Contents by path, e.g. 'Rect 1' (a group at the root) or 'Logo/Fill 1' (an item inside group Logo). Returns what remains in the parent.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `path` | string | yes | Item path: parent group names then the item name/index, '/'-separated. |

### `add_mask`

Add a mask to any layer (solid, footage, precomp, shape, text...): rect (optional rounded corners), ellipse (true bezier circle) or free path, in LAYER pixel coordinates (origin = layer top-left). Defaults to the full layer bounds. Sets mode (default add), feather, opacity, expansion, inverted, motion blur, color and name.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `type` | `rect` \| `ellipse` \| `path` |  | Mask shape (default rect, or path when vertices are given). |
| `position` | number[] |  | rect/ellipse center in LAYER pixels (origin = layer top-left). Default: center of the layer. |
| `size` | number \| number[] |  | rect/ellipse [w,h] in layer pixels. Default: full layer size (shape/text layers: their content bounds). |
| `bounds` | number[] |  | Alternative to position/size: [left, top, width, height] in layer pixels. |
| `roundness` | number |  | rect corner radius px. |
| `vertices` | number[][] |  | Path points [[x,y],...] (type 'path'). Coordinates relative to the group origin. |
| `inTangents` | number[][] |  | Incoming bezier handles per vertex, RELATIVE to each vertex. Default all [0,0] (straight lines). |
| `outTangents` | number[][] |  | Outgoing bezier handles per vertex, relative to each vertex. Default all [0,0]. |
| `closed` | boolean |  | Closed path (default true). |
| `name` | string |  | Mask name (default 'Mask N'). |
| `mode` | `none` \| `add` \| `subtract` \| `intersect` \| `lighten` \| `darken` \| `difference` |  | Mask mode. |
| `inverted` | boolean |  | Invert the mask. |
| `feather` | number \| number[] |  | Mask feather px: number or [x,y]. |
| `opacity` | number |  | Mask opacity 0-100. |
| `expansion` | number |  | Mask expansion px (negative shrinks). |
| `motionBlur` | `same_as_layer` \| `on` \| `off` |  | Mask motion blur. |
| `featherFalloff` | `smooth` \| `linear` |  | Feather falloff. |
| `color` | string \| number[] |  | Mask outline color in the UI. |
| `locked` | boolean |  | Lock the mask. |
| `rotoBezier` | boolean |  | Use RotoBezier for the path. |

### `list_masks` *(read-only)*

List a layer's masks: index, name, mode, inverted, feather, opacity, expansion, vertex count, closed, locked, color, motion blur. detail=true adds path vertices.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `detail` | boolean |  | Include mask path vertices/tangents. |

### `set_mask_properties`

Change properties of one mask (by index or name): rename, mode, inverted, feather, opacity, expansion, motion blur, feather falloff, color, locked, RotoBezier. With 'time', feather/opacity/expansion are keyframed at that time.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `mask` | integer \| string | yes | Mask: 1-based index or mask name (e.g. 'Mask 1'). |
| `newName` | string |  | Rename the mask. |
| `mode` | `none` \| `add` \| `subtract` \| `intersect` \| `lighten` \| `darken` \| `difference` |  | Mask mode. |
| `inverted` | boolean |  | Invert the mask. |
| `feather` | number \| number[] |  | Mask feather px: number or [x,y]. |
| `opacity` | number |  | Mask opacity 0-100. |
| `expansion` | number |  | Mask expansion px (negative shrinks). |
| `motionBlur` | `same_as_layer` \| `on` \| `off` |  | Mask motion blur. |
| `featherFalloff` | `smooth` \| `linear` |  | Feather falloff. |
| `color` | string \| number[] |  | Mask outline color in the UI. |
| `locked` | boolean |  | Lock the mask. |
| `rotoBezier` | boolean |  | Use RotoBezier for the path. |
| `time` | number,string |  | Keyframe feather/opacity/expansion at this time. |

### `set_mask_path`

Replace a mask's path with a rect/ellipse (position/size or bounds in layer pixels) or explicit vertices. With 'time' it sets a Mask Path keyframe (call at two times to animate).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `mask` | integer \| string | yes | Mask: 1-based index or mask name (e.g. 'Mask 1'). |
| `type` | `rect` \| `ellipse` \| `path` |  | Mask shape (default rect, or path when vertices are given). |
| `position` | number[] |  | rect/ellipse center in LAYER pixels (origin = layer top-left). Default: center of the layer. |
| `size` | number \| number[] |  | rect/ellipse [w,h] in layer pixels. Default: full layer size (shape/text layers: their content bounds). |
| `bounds` | number[] |  | Alternative to position/size: [left, top, width, height] in layer pixels. |
| `roundness` | number |  | rect corner radius px. |
| `vertices` | number[][] |  | Path points [[x,y],...] (type 'path'). Coordinates relative to the group origin. |
| `inTangents` | number[][] |  | Incoming bezier handles per vertex, RELATIVE to each vertex. Default all [0,0] (straight lines). |
| `outTangents` | number[][] |  | Outgoing bezier handles per vertex, relative to each vertex. Default all [0,0]. |
| `closed` | boolean |  | Closed path (default true). |
| `time` | number,string |  | Set a keyframe at this time. |
| `detail` | boolean |  | Return the resulting vertices. |

### `delete_mask` *(destructive)*

Delete one or more masks from a layer (by index/name), or all masks with all=true.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `mask` | integer \| string \| integer \| string[] |  | Mask(s) to delete: index, name, or an array. |
| `all` | boolean |  | Delete every mask on the layer. |

### `convert_mask_to_shape`

Copy mask path(s) of a layer into a NEW shape layer (one group per mask with a fill, mask path keyframes included), placed above the source and aligned with it. alignment='copy' (default) copies the source's parent and transform values at the current time; 'parent' parents the shape layer to the source so it follows its animation; 'none' leaves the new layer at default transform. Mask modes/inversion/feather are not converted (reported as warnings).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `masks` | integer \| string \| integer \| string[] \| string |  | Masks to convert (default all). |
| `name` | string |  | New layer name (default '<source> Mask Shapes'). |
| `fill` | string \| number[] \| boolean \| string |  | Fill color (default white; false/'none' = no fill). |
| `useMaskColors` | boolean |  | Fill each shape with its mask's UI color (when fill is not given). |
| `stroke` | string \| number[] \| boolean \| string |  | Optional stroke color. |
| `strokeWidth` | number |  | Stroke width px (default 2). |
| `alignment` | `copy` \| `parent` \| `none` |  | How to align the new layer with the source (default copy). |
| `removeMasks` | boolean |  | Delete the converted masks from the source layer afterwards. |

## Render, export & previews

### `preview_frame` *(read-only)*

Render ONE frame of a composition and return it as an IMAGE so you can see the result of your changes. Use it after every visual change. The frame is downscaled so its longest side is at most maxSize px (default 1024; 0 = full size) and drawn over the comp's background color (default) instead of transparency. Also returns width/height/time as text. Rendering uses a temporary comp that is removed again (one undo step).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `time` | number,string |  | Frame time (seconds, '12f' or timecode). Default: the comp's current time. |
| `maxSize` | integer |  | Longest side in px (default 1024). 0 = full comp resolution. |
| `background` | string \| string \| string \| number[] |  | 'comp' (comp background color, default), 'transparent', or a color '#RRGGBB'. |
| `path` | string |  | Optional absolute .png path to keep the frame (default: a temp previews folder). |

### `preview_frames` *(read-only)*

See an animation at several moments: renders several frames of a comp and returns them as IMAGES (max 6 separate images), or as ONE contact-sheet grid image (contactSheet=true, up to 16 frames, labeled with time and frame number). Give explicit 'times', or 'count' evenly spaced frames over the work area (default) or whole comp.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `times` | number,string[] |  | Explicit frame times. Overrides count. |
| `count` | integer |  | Number of evenly spaced frames (default 4). |
| `range` | `work_area` \| `comp` |  | Span for evenly spaced frames (default work_area). |
| `contactSheet` | boolean |  | Return one grid image instead of separate images (default false). |
| `columns` | integer |  | Contact sheet columns (default: square-ish grid). |
| `labels` | boolean |  | Contact sheet: draw time/frame labels in each cell (default true). |
| `maxSize` | integer |  | Longest side in px: per image (default 512), or of the whole contact sheet (default 1024). |
| `background` | string \| string \| string \| number[] |  | 'comp' (default), 'transparent' or '#RRGGBB'. |

### `export_frame`

Save one frame of a composition as a full-resolution PNG file at a given path (no image is returned, only path and size). Transparent background by default (alpha kept); pass background='comp' or a color to flatten it.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `path` | string | yes | Absolute output path ending in .png (missing folders are created). |
| `time` | number,string |  | Frame time. Default: the comp's current time. |
| `background` | string \| string \| string \| number[] |  | 'transparent' (default), 'comp' or '#RRGGBB'. |
| `overwrite` | boolean |  | Replace an existing file (default true). |

### `add_to_render_queue`

Add a composition to the After Effects render queue. The outputPath extension picks a matching output-module template when none is given (.mp4 -> H.264, .mov -> High Quality (QuickTime), .avi -> Lossless, .tif -> TIFF Sequence with Alpha, .psd -> Photoshop sequence, .aif -> AIFF audio); image sequences get a _[#####] frame-number token. Returns the queue item index (use it with update_render_item / start_render) and the resolved output path. Does not start rendering.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `outputPath` | string |  | Absolute output file path. Without it the item stays 'NEEDS_OUTPUT'. |
| `outputModuleTemplate` | string |  | Output module template name (see list_render_templates), e.g. 'High Quality', 'H.264 - Match Render Settings - 15 Mbps'. |
| `renderSettingsTemplate` | string |  | Render settings template, e.g. 'Best Settings' or 'Draft Settings'. |
| `timeSpan` | `comp` \| `work_area` \| object |  | What to render: 'work_area', 'comp' (whole comp) or {start, duration\|end}. Default: AE's render-settings default (work area). |
| `skipFrames` | integer |  | Render every (n+1)th frame (0 = all). |
| `comment` | string |  | Comment shown in the render queue. |

### `list_render_queue` *(read-only)*

List render queue items: index, comp, status (QUEUED, NEEDS_OUTPUT, UNQUEUED, RENDERING, DONE, ERR_STOPPED, USER_STOPPED, WILL_CONTINUE), render flag, time span, output modules (template, format, path), start time and elapsed seconds when rendered. detail=true adds the full render/output settings; checkFiles=true checks output files exist.

| Argument | Type | Required | Description |
|---|---|---|---|
| `detail` | boolean |  | Include full render settings and output module settings. |
| `checkFiles` | boolean |  | Check whether output files exist (and count sequence frames). |

### `list_render_templates` *(read-only)*

List render settings templates and output module templates available in this After Effects, with each output template's format, file extension, channels and whether it writes an image sequence. Uses a temporary render queue item.

| Argument | Type | Required | Description |
|---|---|---|---|
| `withFormats` | boolean |  | Probe each output template's format/extension (default true). |
| `includeHidden` | boolean |  | Include AE's internal _HIDDEN templates (default false). |

### `update_render_item`

Change a render queue item by index: queue/unqueue it (render flag), templates, output path (extension can pick the template like add_to_render_queue), time span, skip frames, comment.

| Argument | Type | Required | Description |
|---|---|---|---|
| `index` | integer | yes | 1-based render queue item index (see list_render_queue). |
| `render` | boolean |  | true = queued for rendering, false = unqueued. |
| `outputPath` | string |  | New absolute output path. |
| `outputModule` | integer |  | Output module index on the item (default 1). |
| `outputModuleTemplate` | string |  | Output module template name (see list_render_templates), e.g. 'High Quality', 'H.264 - Match Render Settings - 15 Mbps'. |
| `renderSettingsTemplate` | string |  | Render settings template, e.g. 'Best Settings' or 'Draft Settings'. |
| `timeSpan` | `comp` \| `work_area` \| object |  | What to render: 'work_area', 'comp' (whole comp) or {start, duration\|end}. Default: AE's render-settings default (work area). |
| `skipFrames` | integer |  | Render every (n+1)th frame (0 = all). |
| `comment` | string |  | Comment shown in the render queue. |
| `detail` | boolean |  | Return full settings after the change. |

### `remove_render_item` *(destructive)*

Remove one item from the render queue by its 1-based index. Later items move up by one index.

| Argument | Type | Required | Description |
|---|---|---|---|
| `index` | integer | yes | 1-based render queue item index. |

### `clear_render_queue` *(destructive)*

Remove all render queue items, or only finished ones (DONE / stopped) with onlyFinished=true.

| Argument | Type | Required | Description |
|---|---|---|---|
| `onlyFinished` | boolean |  | Only remove items that finished or stopped (default false). |

### `start_render`

Render queued render-queue items inside After Effects and wait until done. WARNING: After Effects is BUSY and unresponsive for the whole render, so keep it short, or use render_with_aerender / queue_in_media_encoder for long renders in the background. 'only' renders just those item indices (other queued items are unqueued during the render and re-queued afterwards). Returns each item's final status and whether its output files exist.

| Argument | Type | Required | Description |
|---|---|---|---|
| `only` | integer[] |  | Render only these 1-based item indices. |

### `render_with_aerender`

Render a comp in the background with aerender.exe (After Effects' command-line renderer), so After Effects stays usable. aerender reads the SAVED project file: fails when the project is unsaved or has unsaved changes unless saveFirst is given (true = save in place, or an absolute .aep path = save as). Returns a job id; poll get_aerender_status for progress. The extension of outputPath picks the output template like add_to_render_queue.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number | yes | Composition name, 'Folder/Name' path, or item id. |
| `outputPath` | string | yes | Absolute output path, e.g. C:/renders/shot.mp4 (sequences get _[#####] added). |
| `outputModuleTemplate` | string |  | Output module template name (see list_render_templates), e.g. 'High Quality', 'H.264 - Match Render Settings - 15 Mbps'. |
| `renderSettingsTemplate` | string |  | Render settings template, e.g. 'Best Settings' or 'Draft Settings'. |
| `startFrame` | integer |  | First frame to render (default: work area start). |
| `endFrame` | integer |  | Last frame to render (inclusive, default: work area end). |
| `saveFirst` | boolean,string |  | true = save the project in place first; a string = save the project as this .aep path first. |
| `extraArgs` | string[] |  | Extra aerender arguments, e.g. ['-mp'] or ['-continueOnMissingFootage']. |

### `get_aerender_status` *(read-only)*

Status of a background aerender job (from render_with_aerender): running or exit code, frames rendered / total, percent, errors and the tail of the log. Without jobId, lists recent jobs.

| Argument | Type | Required | Description |
|---|---|---|---|
| `jobId` | string |  | Job id returned by render_with_aerender. Omit to list recent jobs. |
| `tailLines` | integer |  | Log lines to return (default 15). |

### `cancel_aerender` *(destructive)*

Stop a running background aerender job (kills aerender and its render process).

| Argument | Type | Required | Description |
|---|---|---|---|
| `jobId` | string | yes | Job id returned by render_with_aerender. |

### `queue_in_media_encoder`

Send a comp (or an existing render queue item by index) to Adobe Media Encoder for background encoding; After Effects stays usable. Adds the comp to the render queue with outputPath/templates like add_to_render_queue, then calls queueInAME. Only that item is sent (others are briefly unqueued). Fails clearly when Media Encoder is not installed. validateOnly=true checks everything without launching Media Encoder.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `index` | integer |  | Existing render queue item to send instead of adding the comp. |
| `outputPath` | string |  | Absolute output path (required when adding a comp). |
| `outputModuleTemplate` | string |  | Output module template name (see list_render_templates), e.g. 'High Quality', 'H.264 - Match Render Settings - 15 Mbps'. |
| `renderSettingsTemplate` | string |  | Render settings template, e.g. 'Best Settings' or 'Draft Settings'. |
| `timeSpan` | `comp` \| `work_area` \| object |  | What to render: 'work_area', 'comp' (whole comp) or {start, duration\|end}. Default: AE's render-settings default (work area). |
| `startImmediately` | boolean |  | Start encoding in Media Encoder right away (default false). |
| `validateOnly` | boolean |  | Validate and report without sending to Media Encoder (an added item is removed again). |

## 3D, markers & audio

### `create_camera`

Add a camera to a composition. Pick a lens by focal length (presets 15/20/24/28/35/50/80/135/200 mm, zoom computed from the comp width and 36 mm film) or give zoom in pixels. Default: 50 mm two-node camera at [w/2, h/2, -zoom] looking at the comp center (same framing as no camera). oneNode=true makes a one-node (free) camera that is aimed by Orientation/Rotation instead of a point of interest. Optional depth-of-field settings. Returns the camera with its options.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Layer name (default 'Camera'). |
| `preset` | number,string |  | Lens focal length in mm (presets 15, 20, 24, 28, 35, 50, 80, 135, 200 or any number; '35mm' also works). Zoom = compWidth * mm / 36 (36 mm film). Default 50. |
| `zoom` | number |  | Zoom in pixels (overrides preset). |
| `oneNode` | boolean |  | One-node camera (no point of interest). Default false = two-node. |
| `position` | number[] |  | Camera position [x,y,z] in comp pixels. Default [w/2, h/2, -zoom]. |
| `pointOfInterest` | number[] |  | Point of interest [x,y,z] (two-node only). Default comp center [w/2, h/2, 0]. |
| `depthOfField` | boolean |  | Enable depth of field (focus distance defaults to the zoom distance). |
| `focusDistance` | number |  | Focus distance in pixels. |
| `aperture` | number |  | Aperture in pixels. |
| `blurLevel` | number |  | Blur level % (default 100). |

### `set_camera_options`

Change a camera's Camera Options (zoom or focal length, depth of field, focus distance, aperture, blur level, iris shape/rotation/roundness, bokeh highlight...), statically or as keyframes at 'time'. cameraType switches one-node/two-node. Returns all camera options after the change; options that do not exist for the current renderer are listed in 'skipped'.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `camera` | integer \| string \| object |  | Camera layer (index, name or {id}). Omit = the comp's active camera. |
| `zoom` | number |  | Zoom in pixels (overrides focalLength). |
| `focalLength` | number,string |  | Lens focal length in mm (presets 15, 20, 24, 28, 35, 50, 80, 135, 200 or any number; '35mm' also works). Zoom = compWidth * mm / 36 (36 mm film). Default 50. |
| `depthOfField` | boolean |  | Depth of field on/off. |
| `focusDistance` | number |  | Focus distance in pixels. |
| `aperture` | number |  | Aperture in pixels (bigger = shallower focus). |
| `blurLevel` | number |  | Blur level in % (100 = natural). |
| `focusAreaWidth` | number |  | Focus area width (Advanced 3D renderer). |
| `nearFarBlurLevel` | number[] |  | [near, far] blur level % (Advanced 3D). |
| `irisShape` | number,string |  | Iris shape: 'Fast Rectangle', 'Triangle', 'Square', 'Pentagon', 'Hexagon', 'Heptagon', 'Octagon', 'Nonagon', 'Decagon' (or 1-9). |
| `irisRotation` | number |  | Iris rotation in degrees. |
| `irisRoundness` | number |  | Iris roundness %. |
| `irisAspectRatio` | number |  | Iris aspect ratio. |
| `irisDiffractionFringe` | number |  | Iris diffraction fringe. |
| `highlightGain` | number |  | Bokeh highlight gain. |
| `highlightThreshold` | number |  | Bokeh highlight threshold (0-1). |
| `highlightSaturation` | number |  | Bokeh highlight saturation. |
| `cameraType` | `one-node` \| `two-node` |  | Switch between one-node and two-node camera. |
| `options` | object |  | Any other option by display name or matchName, e.g. {'Iris Rotation': 30} or {'ADBE Light Intensity': 80}. |
| `time` | number,string |  | Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated). |

### `create_light`

Add a light: type 'point' (default), 'spot', 'parallel', 'ambient' or 'environment' (environment needs AE 24.1+ and the Advanced 3D renderer). Sets color, intensity, cone, falloff and shadow options in one call. Spot/parallel lights aim at pointOfInterest (default comp center). Default position: up-left in front of the comp. Layers need to be 3D to be lit.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `type` | `point` \| `spot` \| `parallel` \| `ambient` \| `environment` |  | Light type (default 'point'). |
| `name` | string |  | Layer name (default 'Light'). |
| `position` | number[] |  | Light position [x,y,z]. |
| `pointOfInterest` | number[] |  | Point of interest [x,y,z] for spot/parallel lights. |
| `color` | string \| number[] |  | Light color '#RRGGBB' or [r,g,b]. |
| `intensity` | number |  | Intensity % (100 = default, can exceed 100 or be negative to subtract light). |
| `coneAngle` | number |  | Spot cone angle in degrees (spot lights). |
| `coneFeather` | number |  | Spot cone feather % (spot lights). |
| `falloff` | number \| `None` \| `Smooth` \| `Inverse Square Clamped` |  | Falloff type: 'None', 'Smooth' or 'Inverse Square Clamped' (or 1-3). |
| `radius` | number |  | Falloff radius in px (falloff Smooth / Inverse Square Clamped). |
| `falloffDistance` | number |  | Falloff distance in px (Smooth falloff). |
| `castsShadows` | boolean |  | Light casts shadows (layers also need Casts Shadows on). |
| `shadowDarkness` | number |  | Shadow darkness %. |
| `shadowDiffusion` | number |  | Shadow diffusion in px (soft shadows). |
| `backgroundVisible` | boolean |  | Environment light: show the environment as background. |
| `backgroundOpacity` | number |  | Environment light: background opacity %. |
| `backgroundBlur` | number |  | Environment light: background blur %. |
| `options` | object |  | Any other option by display name or matchName, e.g. {'Iris Rotation': 30} or {'ADBE Light Intensity': 80}. |

### `set_light_options`

Change any light option (type, color, intensity, cone angle/feather, falloff, radius, shadows, environment background) and optionally its position / point of interest, statically or as keyframes at 'time'. Returns the light's options.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `light` | integer \| string \| object | yes | Light layer (index, name or {id}). |
| `type` | `point` \| `spot` \| `parallel` \| `ambient` \| `environment` |  | Change the light type. |
| `position` | number[] |  | Light position [x,y,z]. |
| `pointOfInterest` | number[] |  | Point of interest [x,y,z]. |
| `color` | string \| number[] |  | Light color '#RRGGBB' or [r,g,b]. |
| `intensity` | number |  | Intensity % (100 = default, can exceed 100 or be negative to subtract light). |
| `coneAngle` | number |  | Spot cone angle in degrees (spot lights). |
| `coneFeather` | number |  | Spot cone feather % (spot lights). |
| `falloff` | number \| `None` \| `Smooth` \| `Inverse Square Clamped` |  | Falloff type: 'None', 'Smooth' or 'Inverse Square Clamped' (or 1-3). |
| `radius` | number |  | Falloff radius in px (falloff Smooth / Inverse Square Clamped). |
| `falloffDistance` | number |  | Falloff distance in px (Smooth falloff). |
| `castsShadows` | boolean |  | Light casts shadows (layers also need Casts Shadows on). |
| `shadowDarkness` | number |  | Shadow darkness %. |
| `shadowDiffusion` | number |  | Shadow diffusion in px (soft shadows). |
| `backgroundVisible` | boolean |  | Environment light: show the environment as background. |
| `backgroundOpacity` | number |  | Environment light: background opacity %. |
| `backgroundBlur` | number |  | Environment light: background blur %. |
| `options` | object |  | Any other option by display name or matchName, e.g. {'Iris Rotation': 30} or {'ADBE Light Intensity': 80}. |
| `time` | number,string |  | Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated). |

### `set_material_options`

Set Material Options on one or more layers: casts shadows (off/on/only), accepts shadows/lights, light transmission, ambient, diffuse, specular intensity/shininess, metal, and the Advanced 3D / Cinema 4D reflection and transparency options. Layers that are not 3D are made 3D first (make3D=false to skip them). Values are percentages unless noted.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `make3D` | boolean |  | Turn on the 3D switch for 2D layers (default true). |
| `castsShadows` | `off` \| `on` \| `only` \| boolean |  | Casts Shadows: 'off', 'on' or 'only' (only the shadow renders). |
| `acceptsShadows` | `off` \| `on` \| `only` \| boolean |  | Accepts Shadows: on/off ('only' with Advanced 3D). |
| `acceptsLights` | boolean |  | Accepts Lights. |
| `lightTransmission` | number |  | Light transmission %. |
| `shadowColor` | string \| number[] |  | Shadow color (Advanced 3D). |
| `appearsInReflections` | boolean |  | Appears in reflections. |
| `ambient` | number |  | Ambient %. |
| `diffuse` | number |  | Diffuse %. |
| `specularIntensity` | number |  | Specular intensity %. |
| `shininess` | number |  | Specular shininess %. |
| `metal` | number |  | Metal %. |
| `reflectionIntensity` | number |  | Reflection intensity %. |
| `reflectionSharpness` | number |  | Reflection sharpness %. |
| `reflectionRolloff` | number |  | Reflection rolloff %. |
| `transparency` | number |  | Transparency %. |
| `transparencyRolloff` | number |  | Transparency rolloff %. |
| `indexOfRefraction` | number |  | Index of refraction (1 = air). |
| `options` | object |  | Any other option by display name or matchName, e.g. {'Iris Rotation': 30} or {'ADBE Light Intensity': 80}. |
| `time` | number,string |  | Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated). |

### `point_camera_at`

Aim a camera (or a spot/parallel light) at a layer's world position or at a comp-space point by setting its Point of Interest. One-node cameras are converted to two-node. link=true keeps a 'look at' expression so the camera follows the target when it moves; otherwise the point of interest is set once (at 'time' as a keyframe if given).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `camera` | integer \| string \| object |  | Camera or spot/parallel light layer. Omit = active camera. |
| `target` | integer \| string \| object |  | Layer to aim at (its anchor point in world space). |
| `point` | number[] |  | Comp-space point [x,y,z] to aim at (instead of target). |
| `link` | boolean |  | Keep a live expression link to the target (default false). |
| `time` | number,string |  | Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated). |

### `create_camera_rig`

Create a 3D null 'Camera Control' at the comp center (or 'center') and parent a camera to it, so rotating the null orbits the camera around that point, moving it pans and the camera's Z position dollies. Creates a new one-node camera at 'distance' (default = zoom) unless 'camera' names an existing camera. Returns both layers.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `camera` | integer \| string \| object |  | Existing camera to rig. Omit to create a new one-node camera. |
| `name` | string |  | Name of the new camera (default 'Rig Camera'). |
| `rigName` | string |  | Name of the control null (default 'Camera Control'). |
| `center` | number[] |  | Orbit center [x,y,z] (default comp center, z=0). |
| `distance` | number |  | Camera distance from the center in px (default = zoom). |
| `preset` | number,string |  | Lens focal length in mm (presets 15, 20, 24, 28, 35, 50, 80, 135, 200 or any number; '35mm' also works). Zoom = compWidth * mm / 36 (36 mm film). Default 50. |
| `zoom` | number |  | Zoom in pixels (overrides preset). |

### `orbit_camera`

Animate a camera orbit by keyframing the rig null's rotation: 'degrees' (default 360) over 'duration' (default to comp end) from 'startTime' (default 0) around axis 'y' (default), 'x' or 'z'. Uses the camera's parent null if it has one, otherwise builds a rig (create_camera_rig) around the camera's point of interest; with no camera in the comp it creates rig + camera.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `rig` | integer \| string \| object |  | Rig null (or camera) to animate. |
| `camera` | integer \| string \| object |  | Camera to orbit (default: first camera in the comp, or a new one). |
| `degrees` | number |  | Orbit angle in degrees (default 360; negative = other direction). |
| `duration` | number,string |  | Orbit duration (seconds, '90f'...). Default: until the comp end. |
| `startTime` | number,string |  | Start time (default 0). |
| `axis` | `x` \| `y` \| `z` |  | Rotation axis of the null (default 'y' = horizontal orbit). |
| `ease` | `linear` \| `ease` \| `ease_in` \| `ease_out` |  | Keyframe easing (default linear). |
| `loop` | boolean |  | Add loopOut('offset') so the orbit continues forever. |
| `center` | number[] |  | Orbit center when a rig has to be created. |
| `distance` | number |  | Camera distance when a new camera has to be created. |

### `set_comp_renderer`

Set a composition's 3D renderer: 'classic_3d', 'advanced_3d' (AE 24+, needed for environment lights, shadows from 3D models) or 'cinema_4d' (extrusion / bevel for text and shapes). Omit 'renderer' to just list the current and available renderers.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `renderer` | string |  | 'classic_3d', 'advanced_3d', 'cinema_4d' or a renderer matchName ('ADBE Advanced 3d', 'ADBE Calder', 'ADBE Ernst'). |

### `add_comp_marker`

Add a composition marker at 'time' (default current time) with comment, duration, chapter, URL, label color and protected region.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `time` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `comment` | string |  | Marker comment text. |
| `duration` | number |  | Marker duration in seconds (0 = single-frame marker). |
| `chapter` | string |  | Chapter name (for exported video). |
| `url` | string |  | Web link URL. |
| `frameTarget` | string |  | Web link frame target. |
| `cuePointName` | string |  | Flash/cue point name. |
| `label` | integer |  | Marker color label index 0-16 (0 = none, 1 = red, 2 = yellow, 9 = green ...). |
| `protectedRegion` | boolean |  | Protected region (composition markers with duration; keeps timing when the comp is stretched in Essential Graphics). |
| `params` | object |  | Custom key/value parameters stored on the marker. |

### `add_layer_marker`

Add a marker to a layer at comp 'time' (default current time) with comment, duration, chapter, URL and label color.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `time` | number,string |  | Time: seconds (number), '12f' for frames, or 'HH:MM:SS:FF' timecode. |
| `comment` | string |  | Marker comment text. |
| `duration` | number |  | Marker duration in seconds (0 = single-frame marker). |
| `chapter` | string |  | Chapter name (for exported video). |
| `url` | string |  | Web link URL. |
| `frameTarget` | string |  | Web link frame target. |
| `cuePointName` | string |  | Flash/cue point name. |
| `label` | integer |  | Marker color label index 0-16 (0 = none, 1 = red, 2 = yellow, 9 = green ...). |
| `protectedRegion` | boolean |  | Protected region (composition markers with duration; keeps timing when the comp is stretched in Essential Graphics). |
| `params` | object |  | Custom key/value parameters stored on the marker. |

### `add_markers_bulk`

Add many markers in one call to the composition (default) or to a layer, e.g. from a script, a beat list or subtitles: markers = [{time, comment, duration, label, chapter, url, protectedRegion}, ...]. Time per marker in seconds, '12f' or timecode.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object |  | Add to this layer instead of the composition. |
| `markers` | object[] | yes | Markers to add. |

### `list_markers` *(read-only)*

List composition markers and/or every layer's markers in a comp: index, time, frame, comment, duration, label, chapter, url, protectedRegion. 'layer' lists one layer only. Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `scope` | `all` \| `comp` \| `layers` |  | Which markers (default 'all'). |
| `layer` | integer \| string \| object |  | Only this layer's markers. |
| `limit` | integer |  | Max markers returned (default 500). |

### `remove_markers` *(destructive)*

Remove composition markers (or a layer's markers with 'layer'): all=true, or those matching ALL given filters: indices (1-based, as in list_markers), timeRange {start,end} (inclusive), commentMatch (case-insensitive substring).

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object |  | Remove from this layer instead of the composition. |
| `all` | boolean |  | Remove every marker. |
| `indices` | integer[] |  | 1-based marker indices. |
| `timeRange` | object |  | Inclusive time range. |
| `commentMatch` | string |  | Remove markers whose comment contains this text (case-insensitive). |

### `get_audio_info` *(read-only)*

List the layers with audio in a comp: audio switch, Audio Levels (dB, keyframes), in/out points, source file and duration, applied effects. Read-only. (ExtendScript cannot read sample rate; use audio_to_keyframes / detect_beats to analyse loudness.)

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Only these layers (default: every layer with audio). |
| `withKeys` | boolean |  | Include Audio Levels keyframes (default true, max 50). |

### `set_audio_levels`

Set a layer's Audio Levels in dB (0 = unchanged, negative = quieter), statically, at 'time', or as a list of keys; fadeIn/fadeOut (seconds) add keyframes from/to silentDb (default -48 dB) at the layer's in/out point. Can also switch the audio on/off. clearKeys=true removes existing level keys first.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer: 1-based index, layer name, or {id}/{index}/{name}. 'selected' = first selected layer. |
| `level` | number \| number[] |  | Level in dB (number for both channels or [left, right]). |
| `time` | number,string |  | Set the values as keyframes at this time (seconds, '12f' or timecode). Omit = static value (or a key at the current time when the property is already animated). |
| `keys` | object[] |  | Keyframes [{time, level}] in dB. |
| `fadeIn` | number |  | Fade-in length in seconds from the layer's in point. |
| `fadeOut` | number |  | Fade-out length in seconds ending at the layer's out point. |
| `silentDb` | number |  | Level used as silence for fades (default -48). |
| `clearKeys` | boolean |  | Delete existing Audio Levels keyframes first. |
| `audioEnabled` | boolean |  | Turn the layer's audio switch on/off. |

### `audio_to_keyframes`

Run Animation > Keyframe Assistant > Convert Audio to Keyframes for one audio layer: opens the comp in the viewer, selects only that layer and creates an 'Audio Amplitude' null with Left/Right/Both Channels sliders keyed every frame. Returns the new layer, slider property paths and an expression to link to. The work area is temporarily set to the layer's span unless fullLayer=false.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object | yes | Layer with audio. |
| `name` | string |  | Rename the created amplitude layer. |
| `fullLayer` | boolean |  | Analyse the whole layer (default true) instead of the current work area. |

### `detect_beats`

Find beats/peaks in an 'Audio Amplitude' layer (from audio_to_keyframes; created automatically from 'audioLayer' when missing): samples the channel slider per frame and picks local peaks above threshold (fraction of the max, default 0.5) at least minGap seconds apart (default 0.25). Optionally adds a comp (or layer) marker per beat. Returns beat times in seconds and an average BPM.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `amplitudeLayer` | integer \| string \| object |  | Audio Amplitude layer (default: the first one in the comp). |
| `audioLayer` | integer \| string \| object |  | Audio layer to convert when there is no amplitude layer yet. |
| `channel` | `both` \| `left` \| `right` |  | Channel slider to analyse (default 'both'). |
| `threshold` | number |  | Peak threshold as a fraction of the max amplitude (default 0.5). |
| `absoluteThreshold` | number |  | Absolute slider value threshold (overrides threshold). |
| `minGap` | number |  | Minimum seconds between beats (default 0.25). |
| `startTime` | number,string |  | Analyse from this time (default 0). |
| `endTime` | number,string |  | Analyse until this time (default comp end). |
| `addMarkers` | boolean |  | Add a marker at every beat. |
| `markerLayer` | integer \| string \| object |  | Put beat markers on this layer instead of the comp. |
| `markerComment` | string |  | Marker comment (default 'beat'); a running number is appended unless numberMarkers=false. |
| `numberMarkers` | boolean |  | Append the beat number to the comment (default true). |
| `markerLabel` | integer |  | Marker label color index. |
| `detail` | boolean |  | Also return frame and amplitude per beat. |
| `limit` | integer |  | Max beats returned (default 500). |

### `time_convert` *(read-only)*

Convert between seconds, frames and timecode using a comp's frame rate, drop-frame setting and Start Timecode (displayStartTime). Input auto-detects: number = seconds, '48f' = frames, 'HH:MM:SS:FF' = timecode (';' = drop-frame), '2.5s'. 'timecode' in the result is measured from the comp start (what other tools accept); 'displayTimecode' is what AE shows. Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `value` | number,string |  | Value to convert. |
| `values` | number,string[] |  | Several values to convert at once. |
| `from` | `auto` \| `seconds` \| `frames` \| `timecode` \| `display_timecode` |  | Input unit (default auto). display_timecode = timecode as shown in AE (Start Timecode is subtracted). |
| `fps` | number |  | Frame rate override (no comp needed when given). |
| `dropFrame` | boolean |  | Force drop-frame timecode on/off (29.97/59.94). |

## Workflow, selection & audits

### `undo` *(destructive)*

Undo the last action(s) in After Effects (Edit > Undo, command id 16). Every mutating MCP call is ONE undo step named 'MCP: <tool>', so steps=1 reverts the whole previous tool call. Use after a mistaken change.

| Argument | Type | Required | Description |
|---|---|---|---|
| `steps` | integer |  | How many steps (default 1, max 100). |

### `redo` *(destructive)*

Redo the last undone action(s) (Edit > Redo, command id 2035).

| Argument | Type | Required | Description |
|---|---|---|---|
| `steps` | integer |  | How many steps (default 1, max 100). |

### `find_menu_command` *(read-only)*

Look up After Effects menu command ids by exact English menu text (app.findMenuCommandId), e.g. 'Deselect All' -> 2004. Returns id 0 when not found. Note: 'Undo' resolves to Edit > Purge > Undo, not Edit > Undo (use the undo tool). Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `names` | string[] | yes | Menu item texts exactly as shown in the English UI, e.g. ['Deselect All', 'Select All']. |

### `execute_menu_command` *(destructive)*

Run any After Effects menu command by its menu text or command id (app.executeCommand) - for actions with no dedicated tool, e.g. 'Deselect All', 'Select All', 'Center Anchor Point in Layer Content'. It acts on the ACTIVE comp/panel and current selection. SAFETY: commands that would freeze AE behind a modal dialog or quit/replace/save the project are refused: any name ending with '...', and Quit/Exit, New/Open/Close Project, Save/Save As/Save a Copy/Increment and Save, Revert, Import, Preferences, Project Settings, Collect Files, Purge All Memory & Disk Cache. Ids are only checked against the ids of those commands, so pass an id only for commands you know open no dialog. force=true skips the checks (avoid). 'Undo'/'Redo' by name run Edit > Undo/Redo.

| Argument | Type | Required | Description |
|---|---|---|---|
| `name` | string |  | Exact English menu text, e.g. 'Deselect All'. |
| `id` | integer |  | Command id (from find_menu_command). Used when 'name' is not given. |
| `force` | boolean |  | Run even if the command is on the dialog/quit denylist (default false). Can freeze AE. |

### `get_selection` *(read-only)*

What is selected right now: active project item, the comp (given or active), its selected layers, selected properties (path + layer) with their selected keyframes (index + time in seconds), and selected project items. Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `detail` | boolean |  | Full layer descriptions and property values instead of brief refs (default false). |
| `limit` | integer |  | Max selected properties to list (default 100). |

### `purge_caches` *(destructive)*

Free memory with app.purge (Edit > Purge). target: 'image' (RAM preview/image cache, default, safe), 'snapshot' (comp snapshots), 'undo' (DESTRUCTIVE: erases the undo history, nothing can be undone afterwards), 'all' (all caches INCLUDING undo history).

| Argument | Type | Required | Description |
|---|---|---|---|
| `target` | `image` \| `snapshot` \| `undo` \| `all` |  | Which cache to purge (default 'image'). |

### `project_health_report` *(read-only)*

Audit the open project for problems: missing footage (with file path), placeholders, unused footage, empty folders, comps with zero layers, duplicate solids (same size + color), layers entirely outside their comp's time range, effects from missing plug-ins (matchName not installed), substituted/missing fonts on text layers (AE 24+), and expression errors (property path + error). quick=true skips the slow per-property checks (effects, fonts, expressions). Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `quick` | boolean |  | Skip effects/fonts/expression checks (fast). Default false. |
| `compLimit` | integer |  | Max comps to scan layer by layer (default 200). |
| `listLimit` | integer |  | Max entries per problem list (default 50); counts are always complete for item-level checks. |
| `maxSeconds` | number |  | Stop the layer scan after this many seconds (default 30). |
| `maxDepth` | integer |  | Property-tree depth for the expression scan (default 12). |

### `find_expression_errors` *(read-only)*

List every property whose expression currently errors, in one comp or the whole project: comp, layer, property path, AE's error text and the expression (first 200 chars). Expressions are evaluated at the comp's current time. Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to scan every composition in the project. |
| `limit` | integer |  | Max errors to return (default 100). |
| `maxSeconds` | number |  | Time budget in seconds (default 30). |
| `maxDepth` | integer |  | Property-tree depth to walk (default 12). |

### `search_layers` *(read-only)*

Find layers across all comps (or one comp) by any combination of: name (substring, or regex), layer type, effect (matchName or name substring), has an expression, label color index, 3D. Returns comp {id,name} + layer {index,id,name,type} refs you can pass to other tools. Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to scan every composition in the project. |
| `name` | string |  | Name substring (case-insensitive by default), a regex when regex=true, or '/re/flags'. |
| `regex` | boolean |  | Treat 'name' as a regular expression. |
| `caseSensitive` | boolean |  | Case-sensitive name match (default false). |
| `type` | string \| string[] |  | Layer type(s): text, shape, solid, null, adjustment, precomp, footage, still, audio, camera, light. |
| `effect` | string |  | Only layers with this effect: exact matchName (e.g. 'ADBE Gaussian Blur 2') or name substring. |
| `hasExpression` | boolean |  | true = only layers with at least one expression; false = only layers without. |
| `label` | integer |  | Label color index (0 = none, 1-16). |
| `threeD` | boolean |  | true = only 3D layers; false = only 2D layers. |
| `limit` | integer |  | Max matches (default 200). |
| `maxSeconds` | number |  | Time budget in seconds (default 30). |

### `batch_rename_layers`

Rename many layers of one comp at once. Order of operations: find/replace -> pattern (tokens) -> prefix/suffix -> case. Locked layers are renamed too (temporarily unlocked). Use dryRun=true to preview. Returns the from -> to list.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layers` | integer \| string \| object[] \| `selected` \| `all` |  | Layers: array of layer refs, or 'selected' (default) or 'all'. |
| `pattern` | string |  | New-name template. Tokens: {name} (current name after find/replace), {orig} (original name), {n} counter, {n:3} zero-padded counter, {type}, {id}; layers also {comp} and {index}; items also {folder}. Example: '{comp}_{type}_{n:2}'. |
| `find` | string |  | Text to find in the name (literal unless regex=true). Replaced by 'replace'. |
| `replace` | string |  | Replacement for 'find' (default ''). With regex=true you can use $1, $2 groups. |
| `regex` | boolean |  | Treat 'find' as a JavaScript regular expression (default false). |
| `caseSensitive` | boolean |  | Case-sensitive find (default true). |
| `prefix` | string |  | Text added before the name. |
| `suffix` | string |  | Text added after the name. |
| `case` | `upper` \| `lower` \| `title` \| `sentence` |  | Change letter case (applied last). |
| `start` | number |  | First {n} value (default 1). |
| `step` | number |  | {n} increment (default 1). |
| `filter` | string |  | Only rename names containing this text (case-insensitive), or matching '/regex/flags', e.g. '/^BG/i'. |
| `dryRun` | boolean |  | Only preview the from -> to list, change nothing (default false). |

### `batch_rename_items`

Rename many project items (comps, footage, solids, folders) at once, with the same rules as batch_rename_layers (find/replace -> pattern -> prefix/suffix -> case). A scope is required: items, folder, selected, type and/or filter. Use dryRun=true to preview.

| Argument | Type | Required | Description |
|---|---|---|---|
| `items` | string,number[] |  | Explicit items to rename (names, paths or ids). |
| `folder` | string,number |  | Only items inside this folder ('root' = project root). |
| `recursive` | boolean |  | With folder: include sub-folders (default true). |
| `selected` | boolean |  | Only items selected in the Project panel. |
| `type` | string \| string[] |  | Item kind(s): composition, folder, footage, solid, placeholder, image, video, audio. |
| `pattern` | string |  | New-name template. Tokens: {name} (current name after find/replace), {orig} (original name), {n} counter, {n:3} zero-padded counter, {type}, {id}; layers also {comp} and {index}; items also {folder}. Example: '{comp}_{type}_{n:2}'. |
| `find` | string |  | Text to find in the name (literal unless regex=true). Replaced by 'replace'. |
| `replace` | string |  | Replacement for 'find' (default ''). With regex=true you can use $1, $2 groups. |
| `regex` | boolean |  | Treat 'find' as a JavaScript regular expression (default false). |
| `caseSensitive` | boolean |  | Case-sensitive find (default true). |
| `prefix` | string |  | Text added before the name. |
| `suffix` | string |  | Text added after the name. |
| `case` | `upper` \| `lower` \| `title` \| `sentence` |  | Change letter case (applied last). |
| `start` | number |  | First {n} value (default 1). |
| `step` | number |  | {n} increment (default 1). |
| `filter` | string |  | Only rename names containing this text (case-insensitive), or matching '/regex/flags', e.g. '/^BG/i'. |
| `dryRun` | boolean |  | Only preview the from -> to list, change nothing (default false). |

### `organize_project`

Tidy the Project panel: move items into folders by type. Default folders: comps 'Comps', precomps 'Precomps' (only with separatePrecomps), images 'Footage/Images', video 'Footage/Video', audio 'Audio', solids 'Solids', placeholders 'Footage/Placeholders', other 'Footage/Other' ('/' nests folders; existing folders are reused). Set a category to '' to leave those items where they are. By default only items directly in the project root are moved. Use dryRun=true to preview.

| Argument | Type | Required | Description |
|---|---|---|---|
| `folders` | object |  | Custom folder name per category; '' = don't move that category. |
| `separatePrecomps` | boolean |  | Comps used inside other comps go to the 'precomps' folder (default false). |
| `scopeFolder` | string,number |  | Only organize items in this folder (default: project root). |
| `recursive` | boolean |  | Also organize items in sub-folders of scopeFolder (default false). |
| `parentFolder` | string,number |  | Create the category folders inside this folder (default: project root). |
| `dryRun` | boolean |  | Only report planned moves and folders (default false). |

### `add_to_essential_graphics`

Expose layer properties in the comp's Essential Graphics panel (for .mogrt templates / Premiere): prop.addToMotionGraphicsTemplateAs(comp, name). Pass layer + property (+ name), or a 'properties' list. Optionally set the template name. Returns the comp's controller list.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `layer` | integer \| string \| object |  | Layer that owns the property (1-based index, name or {id}). |
| `property` | string \| string,number[] |  | Property path, '/'-separated, by display name, matchName or 1-based index. Shortcuts: 'Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point', 'Source Text', 'Time Remap', 'Audio Levels'. Examples: 'Transform/Position', 'Effects/Gaussian Blur/Blurriness', 'Contents/Rectangle 1/Fill 1/Color', 'Masks/Mask 1/Mask Feather'. |
| `name` | string |  | Controller name shown in the Essential Graphics panel (default: AE's '<layer> <property>'). |
| `properties` | object[] |  | Several properties to add in one call. |
| `templateName` | string |  | Set the Essential Graphics template name (comp.motionGraphicsTemplateName). |

### `list_essential_graphics` *(read-only)*

The comp's Essential Graphics template name and its controllers (index + name). Read-only.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |

### `export_mogrt`

Export the comp as a Motion Graphics Template (.mogrt) into a folder; the file is named '<templateName>.mogrt'. The project MUST already be saved to a file (otherwise AE opens a Save As dialog, so this tool refuses); with unsaved changes pass saveProject=true to save it first. Add controllers with add_to_essential_graphics beforehand.

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `folder` | string | yes | Absolute output folder (created if missing). |
| `templateName` | string |  | Template name = file name (default: current template name, or the comp name). |
| `overwrite` | boolean |  | Replace an existing file (default false). |
| `saveProject` | boolean |  | Save the project to its existing file first if it has unsaved changes (default false). |

### `create_control_layer`

Create (or reuse) a null named 'Controls' holding Expression Controls (slider, angle, checkbox, color, point, point3d, layer, dropdown), set their values, and optionally link target properties to them with generated expressions (thisComp.layer("Controls").effect("<name>")(1)). Link modes: replace (value = control; a 1D control fills every dimension, e.g. slider -> uniform Scale), add (value + control), multiply (value * control), toggle (checkbox: value or 0), or a custom 'expression' where {ctrl} is replaced by the control reference. Existing controls with the same name are updated, not duplicated. (To add controls to an arbitrary layer without a null, use the effects module.)

| Argument | Type | Required | Description |
|---|---|---|---|
| `comp` | string,number |  | Composition name, 'Folder/Name' path, or item id. Omit to use the active composition. |
| `name` | string |  | Control layer name (default 'Controls'). An existing layer with this name is reused. |
| `reuse` | boolean |  | Reuse an existing layer with that name (default true); false always creates a new null. |
| `label` | integer |  | Label color index for a newly created null. |
| `controls` | object[] |  | Controls to add (or update) on the layer. |
| `links` | object[] |  | Properties to drive from the controls via expressions. |
