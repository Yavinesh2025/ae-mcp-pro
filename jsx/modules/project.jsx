/* project module: project info/settings, items, folders, import, footage interpretation/replace/proxy,
   save/open/close/new, cleanup (remove unused / reduce / consolidate) and collect files.
   Never opens a dialog: every save needs a known file path, every close/open/new needs saveCurrent or discardChanges
   when the project has unsaved changes. */
(function () {


    /* ------------------------------------------------------------ helpers */
    function has(o, k) { return o !== null && o !== undefined && o[k] !== undefined && o[k] !== null; }
    function tryGet(o, key, fn) { try { var v = fn(); if (v !== undefined) { o[key] = v; } } catch (e) {} }

    /** Finer item kind than AEMCP.itemType: composition|folder|solid|placeholder|still|video|audio|footage */
    function kindOf(it) {
        if (it instanceof CompItem) { return "composition"; }
        if (it instanceof FolderItem) { return "folder"; }
        if (it instanceof FootageItem) {
            var s = it.mainSource;
            if (s instanceof SolidSource) { return "solid"; }
            if (s instanceof PlaceholderSource) { return "placeholder"; }
            try { if (s.isStill) { return "still"; } } catch (e) {}
            if (it.hasVideo) { return "video"; }
            if (it.hasAudio) { return "audio"; }
            return "footage";
        }
        return "unknown";
    }
    /** AVItem / Item are not global constructors in AE 26.x, so `instanceof AVItem` throws: test the concrete classes. */
    function isAV(it) { return it instanceof CompItem || it instanceof FootageItem; }
    /** Same fields as AEMCP.describeItem (which uses `instanceof AVItem`, a ReferenceError in AE 26.5) plus `kind`. */
    function describe(it) {
        var o = { id: it.id, name: it.name, type: AEMCP.itemType(it), kind: kindOf(it), path: AEMCP.itemPath(it),
            label: it.label, comment: it.comment, selected: it.selected };
        try { o.parentFolderId = it.parentFolder.id; } catch (e) {}
        if (isAV(it)) {
            o.width = it.width; o.height = it.height; o.pixelAspect = it.pixelAspect;
            o.duration = AEMCP.u.round(it.duration, 4); o.frameRate = AEMCP.u.round(it.frameRate, 4);
            o.hasVideo = it.hasVideo; o.hasAudio = it.hasAudio;
            o.usedIn = it.usedIn.length;
        }
        if (it instanceof FootageItem) {
            o.missing = it.footageMissing;
            try { if (it.file) { o.file = it.file.fsName; } } catch (e3) {}
            try { o.isStill = it.mainSource.isStill; } catch (e4) {}
            if (it.mainSource instanceof SolidSource) { o.color = AEMCP.hex(it.mainSource.color); }
        }
        if (it instanceof FolderItem) { o.numItems = it.numItems; }
        if (it instanceof CompItem) { o.numLayers = it.numLayers; }
        return o;
    }
    function isFileFootage(it) {
        return it instanceof FootageItem && it.mainSource instanceof FileSource;
    }

    /** friendly-name tables: key = value accepted/returned by the tools, value = AE enum member name */
    var T_TIME = { timecode: "TIMECODE", frames: "FRAMES" };
    var T_FCOUNT = { start_0: "FC_START_0", start_1: "FC_START_1", timecode_conversion: "FC_TIMECODE_CONVERSION" };
    var T_FILM = { "16mm": "MM16", "35mm": "MM35" };
    var T_FTCS = { zero: "FTCS_START_0", source: "FTCS_USE_SOURCE_MEDIA" };
    var T_ALPHA = { ignore: "IGNORE", straight: "STRAIGHT", premultiplied: "PREMULTIPLIED", no_alpha: "NO_ALPHA" };
    var T_FIELD = { off: "OFF", upper: "UPPER_FIELD_FIRST", lower: "LOWER_FIELD_FIRST" };
    var T_IMPORT = { footage: "FOOTAGE", comp: "COMP", comp_cropped_layers: "COMP_CROPPED_LAYERS", project: "PROJECT" };

    function friendly(table, enumObj, value) {
        for (var k in table) { if (table.hasOwnProperty(k) && enumObj[table[k]] === value) { return k; } }
        return AEMCP.enumName(enumObj, value);
    }
    function fromFriendly(table, enumObj, name, label) {
        var k = String(name).toLowerCase();
        if (table.hasOwnProperty(k) && enumObj[table[k]] !== undefined) { return enumObj[table[k]]; }
        var up = String(name).toUpperCase();
        if (enumObj[up] !== undefined) { return enumObj[up]; }
        AEMCP.fail("Unknown " + label + " '" + name + "'. Valid: " + AEMCP.u.keys(table).join(", "));
    }

    function getFolder(ref) {
        if (ref === undefined || ref === null || ref === "" || ref === "root" || ref === "/") { return app.project.rootFolder; }
        if (ref === app.project.rootFolder.id) { return app.project.rootFolder; }
        var it = AEMCP.getItem(ref, function (x) { return x instanceof FolderItem; });
        if (!(it instanceof FolderItem)) { AEMCP.fail("Item '" + ref + "' is a " + kindOf(it) + ", not a folder."); }
        return it;
    }
    function getItems(refs, label) {
        if (refs === undefined || refs === null || refs === "") { AEMCP.fail("'" + (label || "items") + "' is required."); }
        if (refs === "selected") {
            var sel = app.project.selection, out = [];
            for (var i = 0; i < sel.length; i++) { out.push(sel[i]); }
            if (!out.length) { AEMCP.fail("No project items are selected."); }
            return out;
        }
        if (!AEMCP.u.isArray(refs)) { refs = [refs]; }
        return AEMCP.u.map(refs, function (r) { return AEMCP.getItem(r); });
    }
    function getFootage(ref) {
        var it = AEMCP.getItem(ref, function (x) { return x instanceof FootageItem; });
        if (!(it instanceof FootageItem)) { AEMCP.fail("Item '" + it.name + "' is a " + kindOf(it) + ", not a footage item."); }
        return it;
    }
    function needFile(path, label) {
        if (path === undefined || path === null || path === "") { AEMCP.fail("'" + (label || "path") + "' is required."); }
        var f = new File(String(path));
        if (!f.exists) { AEMCP.fail("File not found: " + path); }
        return f;
    }
    function ensureFolder(path) {
        var f = new Folder(String(path));
        if (f.exists) { return f; }
        if (f.parent && !f.parent.exists) { ensureFolder(f.parent.fsName); }
        if (!f.create()) { AEMCP.fail("Cannot create folder " + path + " (check permissions / 'Allow Scripts to Write Files')."); }
        return f;
    }
    function samePath(a, b) {
        return String(a).replace(/\//g, "\\").toLowerCase() === String(b).replace(/\//g, "\\").toLowerCase();
    }
    function aepFile(path) {
        var s = String(path);
        if (!/\.(aep|aepx)$/i.test(s)) { s += ".aep"; }
        return new File(s);
    }
    /** true when `item` is `folder` or lives (at any depth) inside it */
    function isInside(item, folder) {
        var f = item;
        while (f) {
            if (f.id === folder.id) { return true; }
            if (f.id === app.project.rootFolder.id) { return false; }
            f = f.parentFolder;
        }
        return false;
    }
    function idSet() {
        var s = {}, p = app.project;
        for (var i = 1; i <= p.numItems; i++) { s[p.item(i).id] = true; }
        return s;
    }
    function newItemsSince(before) {
        var out = [], p = app.project;
        for (var i = 1; i <= p.numItems; i++) { if (!before[p.item(i).id]) { out.push(p.item(i)); } }
        return out;
    }

    /* ------------------------------------------------------------ project info / settings */
    function projectInfo() {
        var p = AEMCP.proj(), o = {};
        o.file = p.file ? p.file.fsName : null;
        o.name = p.file ? p.file.name : "Untitled Project";
        o.dirty = p.dirty;
        o.numItems = p.numItems;
        o.bitsPerChannel = p.bitsPerChannel;
        tryGet(o, "linearBlending", function () { return p.linearBlending; });
        tryGet(o, "workingSpace", function () { return p.workingSpace; });
        tryGet(o, "workingGamma", function () { return p.workingGamma; });
        tryGet(o, "linearizeWorkingSpace", function () { return p.linearizeWorkingSpace; });
        tryGet(o, "compensateForSceneReferredProfiles", function () { return p.compensateForSceneReferredProfiles; });
        tryGet(o, "timeDisplayType", function () { return friendly(T_TIME, TimeDisplayType, p.timeDisplayType); });
        tryGet(o, "framesCountType", function () { return friendly(T_FCOUNT, FramesCountType, p.framesCountType); });
        tryGet(o, "framesUseFeetFrames", function () { return p.framesUseFeetFrames; });
        tryGet(o, "feetFramesFilmType", function () { return friendly(T_FILM, FeetFramesFilmType, p.feetFramesFilmType); });
        tryGet(o, "footageTimecodeDisplayStartType", function () { return friendly(T_FTCS, FootageTimecodeDisplayStartType, p.footageTimecodeDisplayStartType); });
        tryGet(o, "displayStartFrame", function () { return p.displayStartFrame; });
        tryGet(o, "expressionEngine", function () { return p.expressionEngine; });
        tryGet(o, "gpuAccelType", function () { return AEMCP.enumName(GpuAccelType, p.gpuAccelType); });
        tryGet(o, "revision", function () { return p.revision; });
        var counts = { composition: 0, folder: 0, footage: 0, solid: 0, placeholder: 0, still: 0, video: 0, audio: 0, missing: 0 };
        for (var i = 1; i <= p.numItems; i++) {
            var it = p.item(i), k = kindOf(it);
            if (k === "still" || k === "video" || k === "audio") { counts[k]++; counts.footage++; }
            else if (counts[k] !== undefined) { counts[k]++; }
            if (isFileFootage(it) && it.footageMissing) { counts.missing++; }
        }
        o.counts = counts;
        o.renderQueueItems = p.renderQueue.numItems;
        o.activeItem = p.activeItem ? { id: p.activeItem.id, name: p.activeItem.name, type: kindOf(p.activeItem) } : null;
        o.selection = AEMCP.u.map(p.selection, function (s) { return { id: s.id, name: s.name }; });
        return o;
    }

    AEMCP.register("get_project_info", function () { return projectInfo(); }, { undo: false });

    AEMCP.register("list_color_profiles", function (args) {
        var p = AEMCP.proj(), list;
        try { list = p.listColorProfiles(); } catch (e) { AEMCP.fail("listColorProfiles() is not available in AE " + app.version + "."); }
        var out = [], q = args.filter ? String(args.filter).toLowerCase() : null;
        for (var i = 0; i < list.length; i++) {
            if (q && String(list[i]).toLowerCase().indexOf(q) < 0) { continue; }
            out.push(String(list[i]));
        }
        var cur = null;
        try { cur = p.workingSpace; } catch (e2) {}
        return { workingSpace: cur, total: list.length, count: out.length, profiles: out };
    }, { undo: false });

    AEMCP.register("set_project_settings", function (args) {
        var p = AEMCP.proj(), changed = [];
        function set(key, fn) {
            if (!has(args, key)) { return; }
            try { fn(args[key]); changed.push(key); }
            catch (e) { if (e.aemcp) { throw e; } AEMCP.fail("Could not set " + key + " = " + args[key] + ": " + e.toString() + " (AE " + app.version + ")."); }
        }
        set("bitsPerChannel", function (v) {
            v = Number(v);
            if (v !== 8 && v !== 16 && v !== 32) { AEMCP.fail("bitsPerChannel must be 8, 16 or 32."); }
            p.bitsPerChannel = v;
        });
        set("workingSpace", function (v) {
            var list = null;
            try { list = p.listColorProfiles(); } catch (e) {}
            if (list) {
                var hit = null, want = String(v).toLowerCase(), i;
                for (i = 0; i < list.length; i++) { if (String(list[i]) === String(v)) { hit = list[i]; } }
                if (hit === null) { for (i = 0; i < list.length; i++) { if (String(list[i]).toLowerCase() === want) { hit = list[i]; } } }
                if (hit === null) { AEMCP.fail("Unknown working space '" + v + "'. Call list_color_profiles for valid names (or 'None')."); }
                v = hit;
            }
            p.workingSpace = String(v);
        });
        set("workingGamma", function (v) {
            v = Number(v);
            if (v !== 2.2 && v !== 2.4) { AEMCP.fail("workingGamma must be 2.2 or 2.4."); }
            p.workingGamma = v;
        });
        set("linearizeWorkingSpace", function (v) { p.linearizeWorkingSpace = !!v; });
        set("linearBlending", function (v) { p.linearBlending = !!v; });
        set("compensateForSceneReferredProfiles", function (v) { p.compensateForSceneReferredProfiles = !!v; });
        set("timeDisplayType", function (v) { p.timeDisplayType = fromFriendly(T_TIME, TimeDisplayType, v, "timeDisplayType"); });
        set("framesCountType", function (v) { p.framesCountType = fromFriendly(T_FCOUNT, FramesCountType, v, "framesCountType"); });
        set("framesUseFeetFrames", function (v) { p.framesUseFeetFrames = !!v; });
        set("feetFramesFilmType", function (v) { p.feetFramesFilmType = fromFriendly(T_FILM, FeetFramesFilmType, v, "feetFramesFilmType"); });
        set("footageTimecodeDisplayStartType", function (v) {
            p.footageTimecodeDisplayStartType = fromFriendly(T_FTCS, FootageTimecodeDisplayStartType, v, "footageTimecodeDisplayStartType");
        });
        set("displayStartFrame", function (v) {
            v = Number(v);
            if (v !== 0 && v !== 1) { AEMCP.fail("displayStartFrame must be 0 or 1."); }
            p.displayStartFrame = v;
        });
        set("expressionEngine", function (v) {
            v = String(v).toLowerCase();
            if (v === "javascript" || v === "js") { v = "javascript-1.0"; }
            if (v !== "extendscript" && v !== "javascript-1.0") { AEMCP.fail("expressionEngine must be 'extendscript' or 'javascript-1.0'."); }
            p.expressionEngine = v;
        });
        if (!changed.length) { AEMCP.fail("No settings given. Pass at least one of: bitsPerChannel, workingSpace, workingGamma, linearizeWorkingSpace, linearBlending, compensateForSceneReferredProfiles, timeDisplayType, framesCountType, framesUseFeetFrames, feetFramesFilmType, footageTimecodeDisplayStartType, displayStartFrame, expressionEngine."); }
        return { changed: changed, project: projectInfo() };
    });

    /* ------------------------------------------------------------ items: list / info */
    var KIND_ALIASES = { comp: "composition", comps: "composition", compositions: "composition", folders: "folder",
        image: "still", images: "still", movie: "video", movies: "video", sound: "audio", solids: "solid", placeholders: "placeholder" };
    function normKind(k) {
        k = String(k).toLowerCase();
        return KIND_ALIASES[k] || k;
    }
    function matchesKind(it, kinds) {
        if (!kinds) { return true; }
        var k = kindOf(it);
        for (var i = 0; i < kinds.length; i++) {
            var want = kinds[i];
            if (want === k) { return true; }
            if (want === "footage" && (k === "still" || k === "video" || k === "audio" || k === "footage")) { return true; }
        }
        return false;
    }

    AEMCP.register("list_items", function (args) {
        var p = AEMCP.proj(), kinds = null, i;
        var valid = ["composition", "folder", "footage", "solid", "placeholder", "still", "video", "audio"];
        if (has(args, "type")) {
            kinds = AEMCP.u.map(AEMCP.u.isArray(args.type) ? args.type : [args.type], normKind);
            for (i = 0; i < kinds.length; i++) {
                if (AEMCP.u.indexOf(valid, kinds[i]) < 0) { AEMCP.fail("Unknown item type '" + kinds[i] + "'. Valid: " + valid.join(", ")); }
            }
        }
        var folder = has(args, "folder") ? getFolder(args.folder) : null;
        var recursive = args.recursive !== false;
        var sub = has(args, "name") ? String(args.name).toLowerCase() : null;
        var re = null;
        if (has(args, "nameRegex")) {
            try { re = new RegExp(String(args.nameRegex), args.regexFlags !== undefined ? String(args.regexFlags) : "i"); }
            catch (e) { AEMCP.fail("Bad nameRegex: " + e.toString()); }
        }
        var limit = has(args, "limit") ? Number(args.limit) : 200, offset = has(args, "offset") ? Number(args.offset) : 0;
        var out = [], total = 0;
        for (i = 1; i <= p.numItems; i++) {
            var it = p.item(i);
            if (!matchesKind(it, kinds)) { continue; }
            if (folder) {
                if (recursive) { if (it.id === folder.id || !isInside(it, folder)) { continue; } }
                else if (it.parentFolder.id !== folder.id) { continue; }
            }
            if (sub !== null && it.name.toLowerCase().indexOf(sub) < 0) { continue; }
            if (re && !re.test(it.name)) { continue; }
            if (args.missingOnly && !(isFileFootage(it) && it.footageMissing)) { continue; }
            if (args.unusedOnly && !(isAV(it) && it.usedIn.length === 0)) { continue; }
            if (args.selectedOnly && !it.selected) { continue; }
            total++;
            if (total <= offset || out.length >= limit) { continue; }
            out.push(describe(it));
        }
        return { total: total, offset: offset, returned: out.length, truncated: total > offset + out.length, items: out };
    }, { undo: false });

    function interpretation(it) {
        var s = it.mainSource, o = {};
        tryGet(o, "hasAlpha", function () { return s.hasAlpha; });
        tryGet(o, "alphaMode", function () { return friendly(T_ALPHA, AlphaMode, s.alphaMode); });
        tryGet(o, "premulColor", function () { return AEMCP.hex(s.premulColor); });
        tryGet(o, "invertAlpha", function () { return s.invertAlpha; });
        tryGet(o, "isStill", function () { return s.isStill; });
        tryGet(o, "nativeFrameRate", function () { return AEMCP.u.round(s.nativeFrameRate, 4); });
        tryGet(o, "displayFrameRate", function () { return AEMCP.u.round(s.displayFrameRate, 4); });
        tryGet(o, "conformFrameRate", function () { return AEMCP.u.round(s.conformFrameRate, 4); });
        tryGet(o, "loop", function () { return s.loop; });
        tryGet(o, "fieldSeparation", function () { return friendly(T_FIELD, FieldSeparationType, s.fieldSeparationType); });
        tryGet(o, "highQualityFieldSeparation", function () { return s.highQualityFieldSeparation; });
        tryGet(o, "removePulldown", function () { return AEMCP.enumName(PulldownPhase, s.removePulldown); });
        tryGet(o, "pixelAspect", function () { return it.pixelAspect; });
        return o;
    }
    function sourceInfo(src) {
        if (!src) { return null; }
        if (src instanceof SolidSource) { return { type: "solid", color: AEMCP.hex(src.color) }; }
        if (src instanceof PlaceholderSource) { return { type: "placeholder" }; }
        if (src instanceof FileSource) {
            var o = { type: "file", file: src.file ? src.file.fsName : null };
            tryGet(o, "missingFootagePath", function () { return src.missingFootagePath || undefined; });
            return o;
        }
        return { type: "unknown" };
    }

    AEMCP.register("get_item_info", function (args) {
        var it = AEMCP.getItem(args.item), o = describe(it), i;
        if (isAV(it)) {
            var used = [];
            for (i = 0; i < it.usedIn.length; i++) { used.push({ id: it.usedIn[i].id, name: it.usedIn[i].name }); }
            o.usedIn = used;
            tryGet(o, "useProxy", function () { return it.useProxy; });
            tryGet(o, "proxySource", function () { return sourceInfo(it.proxySource); });
            tryGet(o, "footageMissing", function () { return it.footageMissing; });
        }
        if (it instanceof FootageItem) {
            o.source = sourceInfo(it.mainSource);
            o.interpretation = interpretation(it);
        }
        if (it instanceof CompItem) { o.comp = AEMCP.describeComp(it); }
        if (it instanceof FolderItem) {
            var kids = [], max = has(args, "limit") ? Number(args.limit) : 100;
            for (i = 1; i <= it.numItems && kids.length < max; i++) {
                var c = it.item(i);
                kids.push({ id: c.id, name: c.name, kind: kindOf(c) });
            }
            o.children = kids;
        }
        return o;
    }, { undo: false });

    AEMCP.register("find_missing_footage", function (args) {
        var p = AEMCP.proj(), out = [];
        for (var i = 1; i <= p.numItems; i++) {
            var it = p.item(i);
            if (!(it instanceof FootageItem) || !it.footageMissing) { continue; }
            if (!isFileFootage(it) && args.includePlaceholders !== true) { continue; }
            var o = { id: it.id, name: it.name, kind: kindOf(it), path: AEMCP.itemPath(it), usedIn: it.usedIn.length };
            try { if (it.file) { o.file = it.file.fsName; } } catch (e) {}
            try { if (it.mainSource.missingFootagePath) { o.missingFootagePath = it.mainSource.missingFootagePath; } } catch (e2) {}
            out.push(o);
        }
        return { count: out.length, items: out };
    }, { undo: false });

    /* ------------------------------------------------------------ project lifecycle (never shows a dialog) */
    /** Save the open project to `path` (save as). Refuses to overwrite another existing file unless overwrite. */
    function saveTo(path, overwrite) {
        var p = AEMCP.proj(), f = aepFile(path);
        var same = p.file && samePath(p.file.fsName, f.fsName);
        if (f.exists && !same && !overwrite) { AEMCP.fail("File already exists: " + f.fsName + ". Pass overwrite:true to replace it."); }
        ensureFolder(f.parent.fsName);
        p.save(f);
        if (!p.file || !samePath(p.file.fsName, f.fsName)) { AEMCP.fail("Save to " + f.fsName + " did not complete."); }
        return f;
    }
    /** Deal with the current project before it is replaced/closed. */
    function settleCurrent(args, verb) {
        var p = app.project, r = { previousFile: null, saved: null, discardedChanges: false };
        if (!p) { return r; }
        r.previousFile = p.file ? p.file.fsName : null;
        var sc = args.saveCurrent;
        if (sc !== undefined && sc !== null && sc !== false && sc !== "") {
            if (sc === true) {
                if (!p.file) { AEMCP.fail("The open project has never been saved. Pass saveCurrent as a file path (e.g. 'D:/work/my.aep') or discardChanges:true."); }
                p.save(p.file);
                r.saved = p.file.fsName;
            } else {
                r.saved = saveTo(sc, args.overwrite).fsName;
            }
        } else if (p.dirty) {
            if (args.discardChanges !== true) {
                AEMCP.fail("The open project (" + (p.file ? p.file.fsName : "Untitled") + ") has unsaved changes. Pass saveCurrent " +
                    "(true = save to its own file, or a .aep path) or discardChanges:true to " + verb + ".");
            }
            r.discardedChanges = true;
        }
        return r;
    }

    AEMCP.register("new_project", function (args) {
        var r = settleCurrent(args, "create a new project");
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        if (!app.project || app.project.file || app.project.numItems) { app.newProject(); }
        r.project = projectInfo();
        return r;
    }, { undo: false });

    AEMCP.register("open_project", function (args) {
        var f = needFile(args.path, "path");
        if (!/\.(aep|aepx|aet)$/i.test(f.name)) { AEMCP.fail("Not an After Effects project file (.aep/.aepx/.aet): " + f.fsName); }
        var r = settleCurrent(args, "open another project");
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        var proj = app.open(f);
        if (!proj) { AEMCP.fail("After Effects could not open " + f.fsName + "."); }
        r.project = projectInfo();
        return r;
    }, { undo: false });

    AEMCP.register("close_project", function (args) {
        var r = settleCurrent(args, "close it");
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        r.closed = true;
        r.project = app.project ? projectInfo() : null;
        return r;
    }, { undo: false });

    function nextIncrement(base) {
        var f = aepFile(base), dir = f.parent.fsName, nm = decodeURI(f.name);
        var ext = nm.match(/\.(aep|aepx)$/i)[0];
        var stem = nm.substr(0, nm.length - ext.length);
        var m = stem.match(/^(.*)_(\d+)$/), n = 1, width = 3;
        if (m) { stem = m[1]; n = Number(m[2]) + 1; width = Math.max(3, m[2].length); }
        while (true) {
            var num = String(n);
            while (num.length < width) { num = "0" + num; }
            var cand = new File(dir + "/" + stem + "_" + num + ext);
            if (!cand.exists) { return cand; }
            n++;
        }
    }

    AEMCP.register("save_project", function (args) {
        var p = AEMCP.proj(), prev = p.file ? p.file.fsName : null, out = { previousFile: prev };
        if (args.asCopy) {
            if (!args.path) { AEMCP.fail("asCopy needs 'path' (destination of the copy)."); }
            if (!p.file) { AEMCP.fail("asCopy copies the saved .aep on disk, but this project was never saved. Use save_project with 'path' (save as) instead."); }
            if (p.dirty) {
                if (!args.saveFirst) { AEMCP.fail("The project has unsaved changes that a copy of the file on disk would not include. Pass saveFirst:true (saves the open project to its own file first) or save it first."); }
                p.save(p.file);
                out.savedFirst = true;
            }
            var dest = aepFile(args.path);
            if (samePath(dest.fsName, p.file.fsName)) { AEMCP.fail("The copy destination is the open project file itself."); }
            if (dest.exists && !args.overwrite) { AEMCP.fail("File already exists: " + dest.fsName + ". Pass overwrite:true to replace it."); }
            ensureFolder(dest.parent.fsName);
            if (dest.exists) { dest.remove(); }
            if (!p.file.copy(dest.fsName)) { AEMCP.fail("Copy to " + dest.fsName + " failed: " + p.file.error); }
            out.copiedTo = dest.fsName;
            out.project = projectInfo();
            return out;
        }
        var f;
        if (args.incremental) {
            var base = args.path ? args.path : (p.file ? p.file.fsName : null);
            if (!base) { AEMCP.fail("Incremental save needs a base name: this project was never saved, so pass 'path'."); }
            f = saveTo(nextIncrement(base).fsName, false);
        } else if (args.path) {
            f = saveTo(args.path, args.overwrite);
        } else {
            if (!p.file) { AEMCP.fail("This project has never been saved. Pass 'path' (e.g. 'D:/work/my-project.aep'); no Save dialog is ever shown."); }
            p.save(p.file);
            f = p.file;
        }
        out.saved = f.fsName;
        out.project = projectInfo();
        return out;
    }, { undo: false });

    /* ------------------------------------------------------------ import */
    function importOne(path, args, folder) {
        var f = needFile(path, "path");
        var io;
        try { io = new ImportOptions(f); } catch (e) { AEMCP.fail("Cannot import " + f.fsName + ": " + e.toString()); }
        var asName = has(args, "importAs") ? String(args.importAs).toLowerCase() : null;
        if (asName) {
            var t = fromFriendly(T_IMPORT, ImportAsType, asName, "importAs");
            if (!io.canImportAs(t)) {
                var ok = [];
                for (var k in T_IMPORT) { if (T_IMPORT.hasOwnProperty(k)) { try { if (io.canImportAs(ImportAsType[T_IMPORT[k]])) { ok.push(k); } } catch (e2) {} } }
                AEMCP.fail("'" + f.name + "' cannot be imported as " + asName + ". Possible: " + (ok.length ? ok.join(", ") : "none"));
            }
            io.importAs = t;
        }
        if (args.sequence) { io.sequence = true; }
        if (args.forceAlphabetical) { io.forceAlphabetical = true; }
        var before = idSet();
        var item;
        try { item = app.project.importFile(io); }
        catch (e3) { AEMCP.fail("Import of " + f.fsName + " failed: " + e3.toString()); }
        if (!item) { AEMCP.fail("Import of " + f.fsName + " returned nothing."); }
        var created = newItemsSince(before);
        if (folder && folder.id !== app.project.rootFolder.id) {
            var createdIds = {};
            AEMCP.u.each(created, function (c) { createdIds[c.id] = true; });
            AEMCP.u.each(created, function (c) {
                if (!createdIds[c.parentFolder.id]) { c.parentFolder = folder; }
            });
            if (!created.length) { item.parentFolder = folder; }
        }
        if (has(args, "name") && args.name !== "") { item.name = String(args.name); }
        return { item: describe(item), created: AEMCP.u.map(created, function (c) { return { id: c.id, name: c.name, kind: kindOf(c) }; }) };
    }

    AEMCP.register("import_file", function (args) {
        var folder = has(args, "folder") ? getFolder(args.folder) : null;
        var r = importOne(args.path, args, folder);
        r.importedAs = args.importAs || "default";
        return r;
    });

    AEMCP.register("import_files", function (args) {
        if (!args.paths || !AEMCP.u.isArray(args.paths) || !args.paths.length) { AEMCP.fail("'paths' must be a non-empty array of file paths."); }
        var folder = has(args, "folder") ? getFolder(args.folder) : null;
        var stop = args.stopOnError === true, items = [], errors = [];
        var opts = { importAs: args.importAs, sequence: args.sequence, forceAlphabetical: args.forceAlphabetical };
        for (var i = 0; i < args.paths.length; i++) {
            try { items.push(importOne(args.paths[i], opts, folder).item); }
            catch (e) {
                errors.push({ path: args.paths[i], error: e.aemcp ? e.message : e.toString() });
                if (stop) { break; }
            }
        }
        return { imported: items.length, failed: errors.length, items: items, errors: errors };
    });

    AEMCP.register("import_placeholder", function (args) {
        if (!args.name) { AEMCP.fail("'name' is required."); }
        var w = has(args, "width") ? Number(args.width) : 1920, h = has(args, "height") ? Number(args.height) : 1080;
        var fr = has(args, "frameRate") ? Number(args.frameRate) : 30, d = has(args, "duration") ? Number(args.duration) : 10;
        var it = app.project.importPlaceholder(String(args.name), w, h, fr, d);
        if (has(args, "folder")) { it.parentFolder = getFolder(args.folder); }
        return describe(it);
    });

    /* ------------------------------------------------------------ organize */
    AEMCP.register("create_folder", function (args) {
        if (!args.name) { AEMCP.fail("'name' is required."); }
        var parent = has(args, "parent") ? getFolder(args.parent) : app.project.rootFolder;
        if (args.reuseExisting === true) {
            for (var i = 1; i <= parent.numItems; i++) {
                var c = parent.item(i);
                if (c instanceof FolderItem && c.name === String(args.name)) { var d0 = describe(c); d0.existed = true; return d0; }
            }
        }
        var f = app.project.items.addFolder(String(args.name));
        if (parent.id !== app.project.rootFolder.id) { f.parentFolder = parent; }
        var d = describe(f);
        d.existed = false;
        return d;
    });

    AEMCP.register("move_items", function (args) {
        var target = getFolder(has(args, "folder") ? args.folder : "root");
        var items = getItems(args.items, "items"), out = [];
        AEMCP.u.each(items, function (it) {
            if (it.id === app.project.rootFolder.id) { AEMCP.fail("The root folder cannot be moved."); }
            if (it instanceof FolderItem && isInside(target, it)) {
                AEMCP.fail("Cannot move folder '" + it.name + "' into itself or one of its subfolders.");
            }
        });
        AEMCP.u.each(items, function (it) { it.parentFolder = target; out.push(describe(it)); });
        return { folder: target.id === app.project.rootFolder.id ? "root" : AEMCP.itemPath(target), moved: out.length, items: out };
    });

    AEMCP.register("rename_item", function (args) {
        var it = AEMCP.getItem(args.item);
        if (!has(args, "name") || String(args.name) === "") { AEMCP.fail("'name' is required (non-empty)."); }
        var old = it.name;
        it.name = String(args.name);
        var o = describe(it);
        o.previousName = old;
        return o;
    });

    AEMCP.register("delete_items", function (args) {
        var items = getItems(args.items, "items"), ids = [], names = [], i;
        AEMCP.u.each(items, function (it) {
            if (it.id === app.project.rootFolder.id) { AEMCP.fail("The root folder cannot be deleted."); }
            if (it instanceof FolderItem && it.numItems > 0 && args.allowNonEmptyFolders !== true) {
                AEMCP.fail("Folder '" + it.name + "' contains " + it.numItems + " item(s). Pass allowNonEmptyFolders:true to delete it with its contents.");
            }
            if (AEMCP.u.indexOf(ids, it.id) < 0) { ids.push(it.id); names.push(it.name); }
        });
        var before = app.project.numItems, removed = [];
        for (i = 0; i < ids.length; i++) {
            var it2 = null;
            try { it2 = app.project.itemByID(ids[i]); } catch (eGone) { it2 = null; }
            if (!it2) { continue; }
            removed.push({ id: ids[i], name: names[i] });
            it2.remove();
        }
        return { deleted: removed, requested: ids.length, projectItemsRemoved: before - app.project.numItems, numItems: app.project.numItems };
    });

    AEMCP.register("set_item_label", function (args) {
        var items = getItems(args.items !== undefined ? args.items : args.item, "items");
        if (!has(args, "label") && !has(args, "comment")) { AEMCP.fail("Pass 'label' (0-16) and/or 'comment'."); }
        if (has(args, "label")) {
            var l = Number(args.label);
            if (isNaN(l) || l < 0 || l > 16 || Math.floor(l) !== l) { AEMCP.fail("label must be an integer 0-16 (0 = none)."); }
        }
        return { items: AEMCP.u.map(items, function (it) {
            if (has(args, "label")) { it.label = Number(args.label); }
            if (has(args, "comment")) { it.comment = String(args.comment); }
            return describe(it);
        }) };
    });

    AEMCP.register("select_items", function (args) {
        var p = AEMCP.proj(), i;
        if (args.items === "none" || (AEMCP.u.isArray(args.items) && !args.items.length)) {
            for (i = 1; i <= p.numItems; i++) { p.item(i).selected = false; }
            return { selected: [] };
        }
        var items = getItems(args.items, "items");
        if (args.addToSelection !== true) { for (i = 1; i <= p.numItems; i++) { if (p.item(i).selected) { p.item(i).selected = false; } } }
        AEMCP.u.each(items, function (it) { it.selected = true; });
        return { selected: AEMCP.u.map(p.selection, function (s) { return { id: s.id, name: s.name, kind: kindOf(s) }; }) };
    });

    /* ------------------------------------------------------------ footage: replace / reload / interpret / proxy */
    AEMCP.register("replace_footage", function (args) {
        var it = getFootage(args.item), mode = args.mode ? String(args.mode).toLowerCase() : "file";
        var prev = sourceInfo(it.mainSource);
        if (mode === "file") {
            it.replace(needFile(args.path, "path"));
        } else if (mode === "sequence") {
            it.replaceWithSequence(needFile(args.path, "path"), !!args.forceAlphabetical);
        } else if (mode === "solid") {
            var col = has(args, "color") ? AEMCP.color(args.color) : [0.5, 0.5, 0.5];
            it.replaceWithSolid(col, has(args, "name") ? String(args.name) : it.name,
                has(args, "width") ? Number(args.width) : it.width, has(args, "height") ? Number(args.height) : it.height,
                has(args, "pixelAspect") ? Number(args.pixelAspect) : it.pixelAspect);
        } else if (mode === "placeholder") {
            it.replaceWithPlaceholder(has(args, "name") ? String(args.name) : it.name,
                has(args, "width") ? Number(args.width) : it.width, has(args, "height") ? Number(args.height) : it.height,
                has(args, "frameRate") ? Number(args.frameRate) : (it.frameRate || 30),
                has(args, "duration") ? Number(args.duration) : (it.duration || 10));
        } else {
            AEMCP.fail("Unknown mode '" + mode + "'. Valid: file, sequence, solid, placeholder.");
        }
        if (mode !== "solid" && mode !== "placeholder" && has(args, "name")) { it.name = String(args.name); }
        var o = describe(it);
        o.previousSource = prev;
        o.source = sourceInfo(it.mainSource);
        return o;
    });

    AEMCP.register("reload_footage", function (args) {
        var p = AEMCP.proj(), items = [], out = [], skipped = [], i;
        if (args.all === true || args.items === "all") {
            for (i = 1; i <= p.numItems; i++) { if (isFileFootage(p.item(i))) { items.push(p.item(i)); } }
        } else {
            items = getItems(args.items, "items");
        }
        AEMCP.u.each(items, function (it) {
            if (!isFileFootage(it)) { skipped.push({ id: it.id, name: it.name, reason: "not file footage (" + kindOf(it) + ")" }); return; }
            try { it.mainSource.reload(); out.push({ id: it.id, name: it.name, missing: it.footageMissing }); }
            catch (e) { skipped.push({ id: it.id, name: it.name, reason: e.toString() }); }
        });
        return { reloaded: out.length, items: out, skipped: skipped };
    });

    AEMCP.register("set_footage_interpretation", function (args) {
        var items = getItems(args.items !== undefined ? args.items : args.item, "items");
        var keys = ["alphaMode", "premulColor", "invertAlpha", "guessAlphaMode", "conformFrameRate", "loop", "fieldSeparation",
            "highQualityFieldSeparation", "removePulldown", "guessPulldown", "pixelAspect"];
        var any = false;
        AEMCP.u.each(keys, function (k) { if (has(args, k)) { any = true; } });
        if (!any) { AEMCP.fail("Nothing to change. Pass one or more of: " + keys.join(", ") + "."); }
        var out = [];
        AEMCP.u.each(items, function (it) {
            if (!(it instanceof FootageItem)) { AEMCP.fail("'" + it.name + "' is a " + kindOf(it) + ", not footage."); }
            var s = it.mainSource;
            function step(label, fn) {
                try { fn(); }
                catch (e) { if (e.aemcp) { throw e; } AEMCP.fail("'" + it.name + "': could not set " + label + ": " + e.toString()); }
            }
            if (args.guessAlphaMode) { step("guessAlphaMode", function () { s.guessAlphaMode(); }); }
            if (has(args, "alphaMode")) {
                var am = String(args.alphaMode).toLowerCase();
                if (am === "no_alpha") { AEMCP.fail("alphaMode 'no_alpha' is read-only; use ignore, straight or premultiplied."); }
                step("alphaMode", function () { s.alphaMode = fromFriendly(T_ALPHA, AlphaMode, am, "alphaMode"); });
            }
            if (has(args, "premulColor")) { step("premulColor", function () { s.premulColor = AEMCP.color(args.premulColor); }); }
            if (has(args, "invertAlpha")) { step("invertAlpha", function () { s.invertAlpha = !!args.invertAlpha; }); }
            if (has(args, "conformFrameRate")) {
                if (s.isStill) { AEMCP.fail("'" + it.name + "' is a still image; conformFrameRate does not apply."); }
                step("conformFrameRate", function () { s.conformFrameRate = Number(args.conformFrameRate); });
            }
            if (has(args, "loop")) {
                var lp = Number(args.loop);
                if (isNaN(lp) || lp < 1 || lp > 9999) { AEMCP.fail("loop must be 1-9999."); }
                step("loop", function () { s.loop = lp; });
            }
            if (has(args, "fieldSeparation")) {
                var fs = fromFriendly(T_FIELD, FieldSeparationType, args.fieldSeparation, "fieldSeparation");
                // AE refuses fields OFF while a pulldown phase is set: turning fields off clears the pulldown first
                if (fs === FieldSeparationType.OFF && s.removePulldown !== PulldownPhase.OFF) {
                    step("removePulldown", function () { s.removePulldown = PulldownPhase.OFF; });
                }
                step("fieldSeparation", function () { s.fieldSeparationType = fs; });
            }
            if (has(args, "highQualityFieldSeparation")) {
                step("highQualityFieldSeparation", function () { s.highQualityFieldSeparation = !!args.highQualityFieldSeparation; });
            }
            if (has(args, "guessPulldown")) {
                if (s.fieldSeparationType === FieldSeparationType.OFF) { AEMCP.fail("'" + it.name + "': guessPulldown needs fieldSeparation upper/lower first."); }
                step("guessPulldown", function () { s.guessPulldown(AEMCP.enumValue(PulldownMethod, args.guessPulldown, "pulldown method")); });
            }
            if (has(args, "removePulldown")) {
                var rp = AEMCP.enumValue(PulldownPhase, args.removePulldown, "pulldown phase");
                if (rp !== PulldownPhase.OFF && s.fieldSeparationType === FieldSeparationType.OFF) {
                    AEMCP.fail("'" + it.name + "': removePulldown needs fieldSeparation 'upper' or 'lower' (pass it in the same call).");
                }
                step("removePulldown", function () { s.removePulldown = rp; });
            }
            if (has(args, "pixelAspect")) {
                var par = Number(args.pixelAspect);
                if (isNaN(par) || par < 0.01 || par > 100) { AEMCP.fail("pixelAspect must be 0.01-100."); }
                step("pixelAspect", function () { it.pixelAspect = par; });
            }
            var o = describe(it);
            o.interpretation = interpretation(it);
            out.push(o);
        });
        return { items: out };
    });

    AEMCP.register("set_proxy", function (args) {
        var it = AEMCP.getItem(args.item);
        if (!isAV(it)) { AEMCP.fail("'" + it.name + "' is a " + kindOf(it) + "; proxies apply to footage and compositions."); }
        var did = [];
        if (args.clear === true) { it.setProxyToNone(); did.push("cleared"); }
        else if (has(args, "path")) {
            var f = needFile(args.path, "path");
            if (args.sequence) { it.setProxyWithSequence(f, !!args.forceAlphabetical); } else { it.setProxy(f); }
            did.push("set");
        } else if (args.solid) {
            var s = args.solid;
            it.setProxyWithSolid(has(s, "color") ? AEMCP.color(s.color) : [0.5, 0.5, 0.5], s.name || (it.name + " proxy"),
                has(s, "width") ? Number(s.width) : it.width, has(s, "height") ? Number(s.height) : it.height,
                has(s, "pixelAspect") ? Number(s.pixelAspect) : it.pixelAspect);
            did.push("solid");
        } else if (args.placeholder) {
            var ph = args.placeholder;
            it.setProxyWithPlaceholder(ph.name || (it.name + " proxy"), has(ph, "width") ? Number(ph.width) : it.width,
                has(ph, "height") ? Number(ph.height) : it.height, has(ph, "frameRate") ? Number(ph.frameRate) : (it.frameRate || 30),
                has(ph, "duration") ? Number(ph.duration) : (it.duration || 10));
            did.push("placeholder");
        }
        if (has(args, "useProxy")) {
            if (args.useProxy && !it.proxySource) { AEMCP.fail("'" + it.name + "' has no proxy; pass 'path' (or solid/placeholder) to set one."); }
            it.useProxy = !!args.useProxy;
            did.push("useProxy=" + !!args.useProxy);
        }
        if (!did.length) { AEMCP.fail("Pass 'path', 'solid', 'placeholder', 'clear:true' and/or 'useProxy'."); }
        var o = describe(it);
        o.actions = did;
        o.useProxy = it.useProxy;
        o.proxySource = sourceInfo(it.proxySource);
        return o;
    });

    /* ------------------------------------------------------------ cleanup (destructive) */
    AEMCP.register("remove_unused_footage", function () {
        var before = app.project.numItems;
        var n = app.project.removeUnusedFootage();
        return { removed: typeof n === "number" ? n : before - app.project.numItems, numItems: app.project.numItems };
    });

    AEMCP.register("reduce_project", function (args) {
        var items = getItems(args.keep, "keep");
        AEMCP.u.each(items, function (it) { if (!(it instanceof CompItem)) { AEMCP.fail("'" + it.name + "' is not a composition; 'keep' takes compositions."); } });
        var before = app.project.numItems;
        var n = app.project.reduceProject(items);
        return { removed: typeof n === "number" ? n : before - app.project.numItems, kept: AEMCP.u.map(items, function (c) { return { id: c.id, name: c.name }; }),
            numItems: app.project.numItems };
    });

    AEMCP.register("consolidate_footage", function () {
        var before = app.project.numItems;
        var n = app.project.consolidateFootage();
        return { removed: typeof n === "number" ? n : before - app.project.numItems, numItems: app.project.numItems };
    });

    /* ------------------------------------------------------------ collect files */
    var IMG_EXT = /\.(png|jpe?g|tiff?|exr|dpx|tga|psd|bmp|gif|cin|hdr|sgi|rgb|iff|webp|avif|heic|crw|cr2|dng|nef|arw)$/i;

    function collectFromComp(comp, acc, seen) {
        if (seen[comp.id]) { return; }
        seen[comp.id] = true;
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i), src = null;
            try { src = L.source; } catch (e) { src = null; }
            if (!src) { continue; }
            if (src instanceof CompItem) { collectFromComp(src, acc, seen); }
            else if (isFileFootage(src)) { acc[src.id] = src; }
        }
    }
    /** files making up one footage item: [File] for movies/stills, all frames for image sequences */
    function sourceFiles(it) {
        var f = it.file, isSeq = false;
        try { isSeq = !it.mainSource.isStill && IMG_EXT.test(f.name); } catch (e) {}
        if (!isSeq) { return { seq: false, files: [f] }; }
        var nm = decodeURI(f.name), ext = nm.match(/\.[^.]+$/)[0];
        var prefix = nm.substr(0, nm.length - ext.length).replace(/\d+$/, "");
        var all = f.parent.getFiles(), out = [];
        for (var i = 0; i < all.length; i++) {
            if (!(all[i] instanceof File)) { continue; }
            var n2 = decodeURI(all[i].name);
            if (n2.length > ext.length && n2.substr(n2.length - ext.length).toLowerCase() === ext.toLowerCase() &&
                n2.substr(0, prefix.length) === prefix && /^\d+$/.test(n2.substr(prefix.length, n2.length - ext.length - prefix.length))) {
                out.push(all[i]);
            }
        }
        if (!out.length) { out.push(f); }
        var folderName = prefix.replace(/[\s_.\-]+$/, "");
        return { seq: true, files: out, folderName: folderName || decodeURI(f.parent.name), sourceKey: f.parent.fsName + "/" + prefix + ext };
    }

    AEMCP.register("collect_files", function (args) {
        var p = AEMCP.proj();
        if (!args.targetFolder) { AEMCP.fail("'targetFolder' is required."); }
        var sub = args.footageFolderName ? String(args.footageFolderName) : "Footage";
        var dry = args.dryRun === true, overwrite = args.overwrite === true;
        var warnings = [], acc = {}, i;
        if (args.comps) {
            var comps = getItems(args.comps, "comps");
            AEMCP.u.each(comps, function (c) { if (!(c instanceof CompItem)) { AEMCP.fail("'" + c.name + "' is not a composition."); } collectFromComp(c, acc, {}); });
        } else {
            for (i = 1; i <= p.numItems; i++) {
                var it0 = p.item(i);
                if (!isFileFootage(it0)) { continue; }
                if (args.usedOnly && it0.usedIn.length === 0) { continue; }
                acc[it0.id] = it0;
            }
        }
        if (sub === "" || /[\\\/:*?"<>|]/.test(sub)) { AEMCP.fail("footageFolderName must be a plain folder name (no slashes)."); }
        var target = dry ? new Folder(String(args.targetFolder)) : ensureFolder(args.targetFolder);
        var footDir = target.fsName + "/" + sub;
        if (!dry) { ensureFolder(footDir); }
        var usedNames = {}, map = [], missing = [], copied = 0, skipped = 0, bytes = 0, fileCount = 0;
        for (var id in acc) {
            if (!acc.hasOwnProperty(id)) { continue; }
            var it = acc[id];
            if (it.footageMissing || !it.file || !it.file.exists) {
                missing.push({ id: it.id, name: it.name, file: it.file ? it.file.fsName : null });
                continue;
            }
            var sf = sourceFiles(it), first = it.file;
            var key = sf.seq ? sf.folderName : decodeURI(first.name);
            var srcKey = sf.seq ? sf.sourceKey : first.fsName;
            var unique = key;
            if (usedNames[unique.toLowerCase()] && usedNames[unique.toLowerCase()] !== srcKey) {
                unique = it.id + "_" + key;
            }
            usedNames[unique.toLowerCase()] = srcKey;
            var relDir = sub + (sf.seq ? "/" + unique : "");
            var relFirst = relDir + "/" + (sf.seq ? decodeURI(first.name) : unique);
            if (!dry && sf.seq) { ensureFolder(target.fsName + "/" + relDir); }
            for (var j = 0; j < sf.files.length; j++) {
                var src = sf.files[j];
                var destPath = target.fsName + "/" + relDir + "/" + (sf.seq ? decodeURI(src.name) : unique);
                fileCount++;
                bytes += src.length;
                if (dry) { continue; }
                var dest = new File(destPath);
                if (dest.exists && !overwrite) { skipped++; continue; }
                if (dest.exists) { dest.remove(); }
                if (src.copy(destPath)) { copied++; } else { warnings.push("Copy failed: " + src.fsName + " -> " + destPath + " (" + src.error + ")"); }
            }
            map.push({ id: it.id, name: it.name, original: first.fsName, relative: relFirst, sequence: sf.seq, frames: sf.files.length });
        }
        var result = { targetFolder: target.fsName, footageFolder: footDir.replace(/\//g, "\\"), dryRun: dry, footageItems: map.length,
            files: fileCount, totalBytes: bytes, copied: copied, skippedExisting: skipped, missing: missing };
        // project copy (the open project and its file path are never changed)
        var projCopy = null;
        if (args.includeProject !== false) {
            if (!p.file) {
                warnings.push("Project was never saved, so no .aep was copied. Save it first (save_project with a path) and run collect_files again.");
            } else {
                if (p.dirty) {
                    if (args.saveFirst === true && !dry) { p.save(p.file); }
                    else { warnings.push("Project has unsaved changes; the copied .aep is the last saved version" + (dry ? "" : " (pass saveFirst:true to save it first)") + "."); }
                }
                projCopy = target.fsName + "/" + decodeURI(p.file.name);
                if (!dry) {
                    var pd = new File(projCopy);
                    if (pd.exists && !overwrite) { warnings.push("Project copy exists, not overwritten: " + projCopy); }
                    else {
                        if (pd.exists) { pd.remove(); }
                        if (!p.file.copy(projCopy)) { warnings.push("Project copy failed: " + p.file.error); projCopy = null; }
                    }
                }
            }
        }
        result.projectCopy = projCopy;
        if (!dry) {
            var stamp = new Date();
            AEMCP.writeText(target.fsName + "/collect-report.json", AEMCP.json.stringify({ created: stamp.toString(),
                sourceProject: p.file ? p.file.fsName : null, projectCopy: projCopy, footageFolder: sub, items: map, missing: missing, warnings: warnings }));
            var script = "/* Relink script written by AE MCP Pro collect_files on " + stamp.toString() + ".\n" +
                "   Open the collected project copy, then File > Scripts > Run Script File... and pick this file.\n" +
                "   Each footage item (matched by item id, then by original path) is pointed at the copied file next to this script. */\n" +
                "(function () {\n" +
                "    var map = " + AEMCP.json.stringify(map) + ";\n" +
                "    var base = File($.fileName).parent.fsName, done = 0, notFound = [];\n" +
                "    function byPath(p) { for (var i = 1; i <= app.project.numItems; i++) { var it = app.project.item(i);\n" +
                "        if (it instanceof FootageItem && it.mainSource instanceof FileSource && it.file && it.file.fsName === p) { return it; } } return null; }\n" +
                "    app.beginUndoGroup(\"Relink collected footage\");\n" +
                "    for (var i = 0; i < map.length; i++) {\n" +
                "        var m = map[i], it = null;\n" +
                "        try { it = app.project.itemByID(m.id); } catch (eId) { it = null; }\n" +
                "        if (!(it instanceof FootageItem) || !(it.mainSource instanceof FileSource)) { it = byPath(m.original); }\n" +
                "        var f = new File(base + \"/\" + m.relative);\n" +
                "        if (!it || !f.exists) { notFound.push(m.name); continue; }\n" +
                "        if (m.sequence) { it.replaceWithSequence(f, false); } else { it.replace(f); }\n" +
                "        done++;\n" +
                "    }\n" +
                "    app.endUndoGroup();\n" +
                "    return \"Relinked \" + done + \" of \" + map.length + \" footage items\" + (notFound.length ? \"; not found: \" + notFound.join(\", \") : \"\");\n" +
                "}());\n";
            AEMCP.writeText(target.fsName + "/relink-collected.jsx", script);
            result.report = target.fsName + "\\collect-report.json";
            result.relinkScript = target.fsName + "\\relink-collected.jsx";
        }
        result.warnings = warnings;
        result.items = map;
        return result;
    }, { undo: false });
}());
