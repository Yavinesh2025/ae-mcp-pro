/* render module - frame previews, frame export, render queue, Media Encoder, aerender prep.
   Every handler is registered with AEMCP.register("<tool_name>", fn, opts); names match src/tools/render.ts. */
(function () {
    var u = AEMCP.u;

    /* ------------------------------------------------------------ small helpers */
    function q() { return AEMCP.proj().renderQueue; }
    function r4(n) { return u.round(n, 4); }
    function has(o, k) { return u.has(o, k); }
    function safeName(s) { return String(s).replace(/[^A-Za-z0-9_\-]+/g, "_").substr(0, 40); }
    function extOf(p) { var m = String(p).match(/\.([A-Za-z0-9]+)$/); return m ? m[1].toLowerCase() : ""; }
    function baseName(p) { return String(p).replace(/^.*[\\\/]/, ""); }
    function escRe(s) { return String(s).replace(/[\\\^\$\.\*\+\?\(\)\[\]\{\}\|]/g, "\\$&"); }
    function ensureParent(f) {
        var parent = f.parent;
        if (parent && !parent.exists) {
            if (!parent.create()) { AEMCP.fail("Cannot create folder " + parent.fsName); }
        }
    }
    function fileFrom(path, label) {
        if (!path) { AEMCP.fail("'" + (label || "path") + "' is required."); }
        var f = new File(String(path));
        if (!f.fsName || f.fsName.length < 3) { AEMCP.fail("Bad file path '" + path + "'. Use an absolute path."); }
        return f;
    }
    /** Promise-like returned by saveFrameToPng in AE 24+: block until the PNG is written. */
    function waitPromise(res) {
        try { if (res && typeof res.wait === "function") { res.wait(); } } catch (e) {}
        try { if (res && res._hasException) { AEMCP.fail("Frame render failed: " + String(res._exception)); } } catch (e2) { if (e2.aemcp) { throw e2; } }
    }
    function previewDir() {
        var d = new Folder(AEMCP.tempDir() + "/previews");
        if (!d.exists) { d.create(); }
        // keep the folder small: drop previews older than one hour
        try {
            var old = new Date().getTime() - 3600000, files = d.getFiles("*.png");
            for (var i = 0; i < files.length; i++) {
                if (files[i] instanceof File && files[i].modified && files[i].modified.getTime() < old) { files[i].remove(); }
            }
        } catch (e) {}
        return d.fsName;
    }
    function stamp() { return String(new Date().getTime()) + "_" + Math.floor(Math.random() * 1000); }

    /** Snap a time to a frame start and keep it inside the comp. */
    function frameTime(comp, v) {
        var t = AEMCP.time(comp, v), fd = comp.frameDuration;
        if (isNaN(t)) { AEMCP.fail("Bad time '" + v + "'. Use seconds, '12f' or 'HH:MM:SS:FF'."); }
        if (t < -0.0001 || t > comp.duration + 0.0001) {
            AEMCP.fail("Time " + r4(t) + " s is outside comp '" + comp.name + "' (0 - " + r4(comp.duration) + " s).");
        }
        var f = Math.floor(t / fd + 0.0001);
        var last = Math.max(0, Math.round(comp.duration / fd) - 1);
        if (f > last) { f = last; }
        if (f < 0) { f = 0; }
        return { time: f * fd, frame: f };
    }
    /** Background: "transparent" -> null, "comp" (default) -> comp bg color, or any color. */
    function bgColor(comp, v, dflt) {
        if (v === undefined || v === null || v === "") { v = dflt; }
        if (v === "transparent" || v === "none" || v === false) { return null; }
        if (v === "comp") { return comp.bgColor; }
        return AEMCP.color(v);
    }
    function addRect(tc, color, w, h, pos) {
        var L = tc.layers.addShape();
        var root = L.property("ADBE Root Vectors Group");
        var rect = root.addProperty("ADBE Vector Shape - Rect");
        rect.property("ADBE Vector Rect Size").setValue([w, h]);
        var fill = root.addProperty("ADBE Vector Graphic - Fill");
        fill.property("ADBE Vector Fill Color").setValue([color[0], color[1], color[2], 1]);
        L.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
        return L;
    }
    function addLabel(tc, text, size, pos) {
        var L = tc.layers.addText(text);
        var sp = L.property("ADBE Text Properties").property("ADBE Text Document");
        var td = sp.value;
        td.fontSize = size;
        td.applyFill = true; td.fillColor = [1, 1, 1];
        td.applyStroke = true; td.strokeColor = [0, 0, 0]; td.strokeWidth = Math.max(1, Math.round(size / 8));
        try { td.strokeOverFill = false; } catch (e) {}
        td.justification = ParagraphJustification.LEFT_JUSTIFY;
        sp.setValue(td);
        L.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
        return L;
    }
    function tempComp(name, w, h, comp) {
        return AEMCP.proj().items.addComp(name, Math.max(4, Math.round(w)), Math.max(4, Math.round(h)),
            comp.pixelAspect, Math.max(comp.frameDuration * 2, 0.1), comp.frameRate);
    }
    function savePng(comp, t, f) {
        if (typeof comp.saveFrameToPng !== "function") { AEMCP.fail("CompItem.saveFrameToPng is not available in this After Effects version."); }
        ensureParent(f);
        if (f.exists) { f.remove(); }
        waitPromise(comp.saveFrameToPng(t, f));
    }

    /** Render one frame of comp to f. opts: {maxSize, bg (null = transparent)}. Uses a temp comp when scaling or
        adding a background; the temp comp is always removed (the whole call is one undo group). */
    function renderFrame(comp, t, f, maxSize, bg) {
        var w = comp.width, h = comp.height, s = 1;
        if (maxSize && maxSize > 0 && Math.max(w, h) > maxSize) { s = maxSize / Math.max(w, h); }
        if (s === 1 && !bg) {
            savePng(comp, t, f);
            return { width: w, height: h, scale: 1 };
        }
        var tw = Math.max(4, Math.round(w * s)), th = Math.max(4, Math.round(h * s));
        var tc = tempComp("AEMCP_preview_tmp", tw, th, comp);
        try {
            if (bg) { addRect(tc, bg, tw + 4, th + 4, [tw / 2, th / 2]); }
            var L = tc.layers.add(comp);
            L.startTime = -t;
            L.property("ADBE Transform Group").property("ADBE Position").setValue([tw / 2, th / 2]);
            L.property("ADBE Transform Group").property("ADBE Scale").setValue([tw / w * 100, th / h * 100]);
            savePng(tc, 0, f);
        } finally {
            try { tc.remove(); } catch (eR) {}
        }
        return { width: tw, height: th, scale: r4(tw / w) };
    }

    /* ------------------------------------------------------------ previews */
    AEMCP.register("preview_frame", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var ft = frameTime(comp, has(args, "time") ? args.time : comp.time);
        var maxSize = has(args, "maxSize") ? Number(args.maxSize) : 1024;
        var bg = bgColor(comp, args.background, "comp");
        var f = args.path ? fileFrom(args.path) : new File(previewDir() + "/" + safeName(comp.name) + "_f" + ft.frame + "_" + stamp() + ".png");
        var dim = renderFrame(comp, ft.time, f, maxSize, bg);
        return { file: f.fsName, comp: comp.name, time: r4(ft.time), frame: ft.frame, width: dim.width, height: dim.height,
            scale: dim.scale, compWidth: comp.width, compHeight: comp.height, background: bg ? AEMCP.hex(bg) : "transparent" };
    });

    function spacedTimes(comp, args) {
        var out = [], i;
        if (args.times && args.times.length) {
            for (i = 0; i < args.times.length; i++) { out.push(frameTime(comp, args.times[i])); }
            return out;
        }
        var n = has(args, "count") ? Math.max(1, Math.round(Number(args.count))) : 4;
        var useComp = args.range === "comp";
        var start = useComp ? 0 : comp.workAreaStart, dur = useComp ? comp.duration : comp.workAreaDuration;
        var span = Math.max(0, dur - comp.frameDuration);
        for (i = 0; i < n; i++) { out.push(frameTime(comp, n === 1 ? start : start + span * i / (n - 1))); }
        return out;
    }

    AEMCP.register("preview_frames", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var ts = spacedTimes(comp, args), i;
        var bg = bgColor(comp, args.background, "comp");
        var dir = previewDir(), base = safeName(comp.name) + "_" + stamp();
        if (!args.contactSheet) {
            if (ts.length > 6) { AEMCP.fail("At most 6 separate frames per call (got " + ts.length + "). Use contactSheet=true for up to 16."); }
            var maxSize = has(args, "maxSize") ? Number(args.maxSize) : 512, frames = [];
            for (i = 0; i < ts.length; i++) {
                var f = new File(dir + "/" + base + "_" + i + "_f" + ts[i].frame + ".png");
                var dim = renderFrame(comp, ts[i].time, f, maxSize, bg);
                frames.push({ file: f.fsName, time: r4(ts[i].time), frame: ts[i].frame, width: dim.width, height: dim.height });
            }
            return { comp: comp.name, compWidth: comp.width, compHeight: comp.height, frames: frames };
        }
        // contact sheet: one temp comp, the comp placed once per cell with startTime = -t so cell i shows time t_i at 0
        if (ts.length > 16) { AEMCP.fail("At most 16 frames in a contact sheet (got " + ts.length + ")."); }
        var n = ts.length, cols = has(args, "columns") ? Math.max(1, Math.min(n, Math.round(Number(args.columns)))) : Math.ceil(Math.sqrt(n));
        var rows = Math.ceil(n / cols), gap = 4;
        var sheetMax = has(args, "maxSize") ? Number(args.maxSize) : 1024;
        if (!(sheetMax > 0)) { sheetMax = 4096; }
        var s = Math.min(1, (sheetMax - gap * (cols + 1)) / (cols * comp.width), (sheetMax - gap * (rows + 1)) / (rows * comp.height));
        var cw = Math.max(4, Math.round(comp.width * s)), ch = Math.max(4, Math.round(comp.height * s));
        var sw = cols * cw + gap * (cols + 1), sh = rows * ch + gap * (rows + 1);
        var tc = tempComp("AEMCP_sheet_tmp", sw, sh, comp);
        var sheetFile = new File(dir + "/" + base + "_sheet.png"), cells = [];
        try {
            addRect(tc, [0.12, 0.12, 0.12], sw + 4, sh + 4, [sw / 2, sh / 2]);
            var labels = args.labels !== false, fsz = Math.max(9, Math.round(ch * 0.09));
            for (i = 0; i < n; i++) {
                var cx = gap + (i % cols) * (cw + gap), cy = gap + Math.floor(i / cols) * (ch + gap);
                var center = [cx + cw / 2, cy + ch / 2];
                if (bg) { addRect(tc, bg, cw, ch, center); }
                var L = tc.layers.add(comp);
                L.startTime = -ts[i].time;
                L.property("ADBE Transform Group").property("ADBE Position").setValue(center);
                L.property("ADBE Transform Group").property("ADBE Scale").setValue([cw / comp.width * 100, ch / comp.height * 100]);
                if (labels) { addLabel(tc, r4(ts[i].time) + "s  f" + ts[i].frame, fsz, [cx + 4, cy + ch - 4]); }
                cells.push({ cell: i + 1, row: Math.floor(i / cols) + 1, column: (i % cols) + 1, time: r4(ts[i].time), frame: ts[i].frame });
            }
            savePng(tc, 0, sheetFile);
        } finally {
            try { tc.remove(); } catch (eR) {}
        }
        return { comp: comp.name, compWidth: comp.width, compHeight: comp.height, contactSheet: true, file: sheetFile.fsName,
            width: sw, height: sh, columns: cols, rows: rows, cellWidth: cw, cellHeight: ch, cells: cells };
    });

    AEMCP.register("export_frame", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var ft = frameTime(comp, has(args, "time") ? args.time : comp.time);
        var f = fileFrom(args.path);
        if (extOf(f.fsName) !== "png") { f = new File(f.fsName + ".png"); }
        if (f.exists && args.overwrite === false) { AEMCP.fail("File exists: " + f.fsName + " (overwrite=false)."); }
        var bg = bgColor(comp, args.background, "transparent");
        var dim = renderFrame(comp, ft.time, f, 0, bg);
        return { path: f.fsName, comp: comp.name, time: r4(ft.time), frame: ft.frame, width: dim.width, height: dim.height,
            exists: f.exists, size: f.exists ? f.length : null, background: bg ? AEMCP.hex(bg) : "transparent" };
    });

    /* ------------------------------------------------------------ render queue helpers */
    var EXT_PREF = { mp4: "H.264 - Match Render Settings - 15 Mbps", mov: "High Quality", avi: "Lossless",
        tif: "TIFF Sequence with Alpha", psd: "Photoshop", aif: "AIFF 48kHz" };
    var EXT_ALIAS = { tiff: "tif", jpeg: "jpg", aiff: "aif", m4v: "mp4" };
    var DONE_STATES = ["DONE", "ERR_STOPPED", "USER_STOPPED"];

    function normExt(e) { e = String(e).toLowerCase(); return EXT_ALIAS[e] || e; }
    function visible(list) { return AEMCP.u.filter(list, function (t) { return String(t).indexOf("_HIDDEN") !== 0; }); }
    function statusName(r) { return AEMCP.enumName(RQItemStatus, r.status); }
    function rqItem(index) {
        var Q = q(), i = Number(index);
        if (index === undefined || index === null || isNaN(i)) { AEMCP.fail("'index' (1-based render queue item index) is required."); }
        if (i < 1 || i > Q.numItems) { AEMCP.fail("Render queue item " + index + " does not exist (queue has " + Q.numItems + " items)."); }
        return Q.item(i);
    }
    function pickTemplate(list, name, label) {
        var s = String(name), i;
        for (i = 0; i < list.length; i++) { if (list[i] === s) { return list[i]; } }
        for (i = 0; i < list.length; i++) { if (u.norm(list[i]) === u.norm(s)) { return list[i]; } }
        AEMCP.fail("Unknown " + label + " template '" + name + "'. Available: " + visible(list).join(", "));
    }
    function omFormat(om) {
        try { return om.getSettings(GetSettingsFormat.STRING)["Format"]; } catch (e) { return null; }
    }
    /** Output format name (getSettings "Format") -> file extension. Never assign om.file just to probe: AE remembers
        the last output file name a script set and pre-fills it for every new render queue item (also the user's). */
    var FORMAT_EXT = [[/H\.264|MPEG4|MP4/i, "mp4"], [/QuickTime/i, "mov"], [/AVI/i, "avi"], [/TIFF/i, "tif"],
        [/PNG/i, "png"], [/JPEG/i, "jpg"], [/Photoshop/i, "psd"], [/OpenEXR|EXR/i, "exr"], [/DPX|Cineon/i, "dpx"],
        [/Targa/i, "tga"], [/Radiance/i, "hdr"], [/AIFF/i, "aif"], [/IFF/i, "iff"], [/WAV/i, "wav"], [/MP3/i, "mp3"],
        [/MXF/i, "mxf"], [/GIF/i, "gif"], [/SGI/i, "sgi"], [/Bitmap|BMP/i, "bmp"]];
    function formatExt(fmt) {
        if (!fmt) { return null; }
        for (var i = 0; i < FORMAT_EXT.length; i++) { if (FORMAT_EXT[i][0].test(fmt)) { return FORMAT_EXT[i][1]; } }
        return null;
    }
    /** Find an output-module template whose format writes files with extension ext. Mutates om (caller re-applies). */
    function templateForExt(om, ext) {
        var T = om.templates;
        if (EXT_PREF[ext] && u.indexOf(T, EXT_PREF[ext]) >= 0) { return EXT_PREF[ext]; }
        var V = visible(T), seen = [];
        for (var i = 0; i < V.length; i++) {
            try {
                om.applyTemplate(V[i]);
                var e = formatExt(omFormat(om));
                if (e === ext) { return V[i]; }
                if (e && u.indexOf(seen, e) < 0) { seen.push(e); }
            } catch (e1) {}
        }
        AEMCP.fail("No output module template writes '." + ext + "' files. Extensions available from templates: " + seen.join(", ") +
            ". Pass outputModuleTemplate explicitly or create a custom template in AE (e.g. a PNG Sequence template).");
    }
    /** Point an output module at path; sequences get a _[#####] frame-number token when missing. */
    function setOutputPath(om, path) {
        var f = fileFrom(path, "outputPath");
        ensureParent(f);
        om.file = f;
        var fmt = omFormat(om) || "";
        var got = om.file ? om.file.fsName : f.fsName;
        if (/Sequence/i.test(fmt) && baseName(got).indexOf("[#") < 0) {
            var b = baseName(got), dot = b.lastIndexOf(".");
            var nb = dot > 0 ? b.substr(0, dot) + "_[#####]" + b.substr(dot) : b + "_[#####]";
            om.file = new File(om.file.parent.fsName + "/" + nb);
            got = om.file.fsName;
        }
        return got;
    }
    function applyOutput(r, omIndex, args) {
        var n = omIndex ? Number(omIndex) : 1;
        if (n < 1 || n > r.numOutputModules) { AEMCP.fail("Output module " + n + " does not exist (item has " + r.numOutputModules + ")."); }
        var om = r.outputModule(n), notes = [];
        var tpl = null;
        if (args.outputModuleTemplate) {
            tpl = pickTemplate(om.templates, args.outputModuleTemplate, "output module");
        } else if (args.outputPath && args.autoTemplate !== false) {
            var ext = normExt(extOf(args.outputPath));
            if (ext) { tpl = templateForExt(om, ext); }
        }
        if (tpl) { om.applyTemplate(tpl); }
        var resolved = null;
        if (args.outputPath) {
            resolved = setOutputPath(om, args.outputPath);
            var want = normExt(extOf(args.outputPath)), gotExt = normExt(extOf(resolved));
            if (want && gotExt && want !== gotExt) { notes.push("Format '" + omFormat(om) + "' writes ." + gotExt + " files, so the extension was changed."); }
        } else if (tpl && om.file) {
            // applying a template can change the extension of an existing output path
            resolved = om.file.fsName;
        }
        return { template: tpl, path: resolved, notes: notes };
    }
    function applyTimeSpan(r, comp, ts) {
        if (ts === undefined || ts === null) { return; }
        if (ts === "comp") { r.timeSpanStart = 0; r.timeSpanDuration = comp.duration; return; }
        if (ts === "work_area") { r.timeSpanStart = comp.workAreaStart; r.timeSpanDuration = comp.workAreaDuration; return; }
        if (typeof ts !== "object") { AEMCP.fail("timeSpan must be 'comp', 'work_area' or {start, duration|end}."); }
        var start = has(ts, "start") ? AEMCP.time(comp, ts.start) : r.timeSpanStart;
        var dur;
        if (has(ts, "duration")) { dur = AEMCP.time(comp, ts.duration); }
        else if (has(ts, "end")) { dur = AEMCP.time(comp, ts.end) - start; }
        else { dur = r.timeSpanDuration; }
        if (!(dur > 0)) { AEMCP.fail("timeSpan duration must be > 0."); }
        r.timeSpanStart = start;
        r.timeSpanDuration = dur;
    }
    function outputInfo(path) {
        if (!path) { return { path: null, exists: false }; }
        var f = new File(path), name = baseName(f.fsName);
        if (name.indexOf("[#") < 0) { return { path: f.fsName, exists: f.exists, size: f.exists ? f.length : 0 }; }
        var m = name.match(/^(.*)\[#+\](.*)$/), count = 0, size = 0;
        if (m) {
            var re = new RegExp("^" + escRe(m[1]) + "\\d+" + escRe(m[2]) + "$", "i");
            var files = f.parent.exists ? f.parent.getFiles() : [];
            for (var i = 0; i < files.length; i++) {
                if (files[i] instanceof File && re.test(files[i].displayName)) { count++; size += files[i].length; }
            }
        }
        return { path: f.fsName, sequence: true, exists: count > 0, files: count, size: size };
    }
    function describeOM(om, i, withFiles) {
        var o = { index: i, template: null, path: null, format: omFormat(om) };
        try { o.template = om.name; } catch (e) {}
        try { if (om.file) { o.path = om.file.fsName; } } catch (e2) {}
        if (withFiles && o.path) { var fi = outputInfo(o.path); o.exists = fi.exists; o.size = fi.size; if (fi.sequence) { o.files = fi.files; } }
        return o;
    }
    function describeRQ(r, i, detail, withFiles) {
        var o = { index: i, comp: null, status: statusName(r), render: r.render };
        try { o.comp = { id: r.comp.id, name: r.comp.name }; } catch (e) {}
        try {
            o.timeSpanStart = r4(r.timeSpanStart); o.timeSpanDuration = r4(r.timeSpanDuration);
            o.frames = Math.round(r.timeSpanDuration * r.comp.frameRate);
        } catch (e2) {}
        try { o.skipFrames = r.skipFrames; } catch (e3) {}
        try { if (r.startTime) { o.startTime = r.startTime.toString(); } } catch (e4) {}
        try { if (r.elapsedSeconds) { o.elapsedSeconds = r.elapsedSeconds; } } catch (e5) {}
        try { if (r.comment) { o.comment = r.comment; } } catch (e6) {}
        o.outputModules = [];
        for (var k = 1; k <= r.numOutputModules; k++) { o.outputModules.push(describeOM(r.outputModule(k), k, withFiles)); }
        if (detail) {
            try { o.renderSettings = r.getSettings(GetSettingsFormat.STRING); } catch (e7) {}
            try { o.outputModuleSettings = r.outputModule(1).getSettings(GetSettingsFormat.STRING); } catch (e8) {}
        }
        return o;
    }
    function indexOfItem(r) {
        var Q = q();
        for (var i = 1; i <= Q.numItems; i++) { if (Q.item(i) === r) { return i; } }
        return Q.numItems;
    }
    function notRendering() { if (q().rendering) { AEMCP.fail("The render queue is rendering right now. Wait for it to finish."); } }

    /** Temporarily un-queue every queued item not in `only` (1-based indices), run fn, restore. */
    function withOnly(only, fn) {
        var Q = q(), restore = [], i, r;
        if (only && only.length) {
            var want = [];
            for (i = 0; i < only.length; i++) { rqItem(only[i]); want.push(Number(only[i])); }
            for (i = 1; i <= Q.numItems; i++) {
                r = Q.item(i);
                if (u.indexOf(want, i) < 0) {
                    if (r.status === RQItemStatus.QUEUED) { r.render = false; restore.push(r); }
                } else if (r.status !== RQItemStatus.QUEUED) {
                    try { r.render = true; } catch (e) {}
                }
            }
            for (i = 0; i < want.length; i++) {
                r = Q.item(want[i]);
                if (r.status !== RQItemStatus.QUEUED) {
                    for (var j = 0; j < restore.length; j++) { try { restore[j].render = true; } catch (eR) {} }
                    AEMCP.fail("Render queue item " + want[i] + " cannot be queued (status " + statusName(r) + "). " +
                        (r.status === RQItemStatus.NEEDS_OUTPUT ? "Set an output path with update_render_item." : "Finished items must be re-added."));
                }
            }
        }
        try { return fn(); } finally {
            for (i = 0; i < restore.length; i++) { try { restore[i].render = true; } catch (e2) {} }
        }
    }
    function queuedIndices() {
        var Q = q(), out = [];
        for (var i = 1; i <= Q.numItems; i++) { if (Q.item(i).status === RQItemStatus.QUEUED) { out.push(i); } }
        return out;
    }
    function addItem(args) {
        var comp = AEMCP.getComp(args.comp);
        notRendering();
        var r = q().items.add(comp), notes = [];
        try {
            if (args.renderSettingsTemplate) { r.applyTemplate(pickTemplate(r.templates, args.renderSettingsTemplate, "render settings")); }
            var out = applyOutput(r, 1, args);
            notes = out.notes;
            applyTimeSpan(r, comp, args.timeSpan);
            if (has(args, "skipFrames")) { r.skipFrames = Number(args.skipFrames); }
            if (args.comment) { r.comment = String(args.comment); }
        } catch (e) {
            try { r.remove(); } catch (eR) {}
            throw e;
        }
        return { item: r, notes: notes };
    }

    /* ------------------------------------------------------------ render queue tools */
    AEMCP.register("add_to_render_queue", function (args) {
        var a = addItem(args), idx = indexOfItem(a.item);
        var o = describeRQ(a.item, idx, false, false);
        o.outputPath = o.outputModules.length ? o.outputModules[0].path : null;
        if (a.notes.length) { o.notes = a.notes; }
        if (a.item.status === RQItemStatus.NEEDS_OUTPUT) { o.hint = "No output path yet: set one with update_render_item before rendering."; }
        return o;
    });

    AEMCP.register("list_render_queue", function (args) {
        var Q = q(), items = [];
        for (var i = 1; i <= Q.numItems; i++) { items.push(describeRQ(Q.item(i), i, !!args.detail, !!args.checkFiles)); }
        return { numItems: Q.numItems, rendering: Q.rendering, queued: queuedIndices().length, items: items };
    }, { undo: false });

    AEMCP.register("list_render_templates", function (args) {
        var Q = q(), p = AEMCP.proj(), comp = null, tmpComp = null, r = null, i;
        for (i = 1; i <= p.numItems; i++) { if (p.item(i) instanceof CompItem) { comp = p.item(i); break; } }
        if (!comp) { comp = tmpComp = p.items.addComp("AEMCP_tpl_tmp", 64, 64, 1, 1, 30); }
        var out = {};
        try {
            r = Q.items.add(comp);
            var om = r.outputModule(1);
            var rs = r.templates, oms = om.templates;
            if (!args.includeHidden) { rs = visible(rs); oms = visible(oms); }
            out.renderSettings = rs;
            out.defaultOutputModule = om.name;
            if (args.withFormats === false) {
                out.outputModules = oms;
            } else {
                out.outputModules = [];
                for (i = 0; i < oms.length; i++) {
                    var d = { name: oms[i] };
                    try {
                        om.applyTemplate(oms[i]);
                        var s = om.getSettings(GetSettingsFormat.STRING);
                        d.format = s["Format"]; d.extension = formatExt(d.format); d.channels = s["Channels"];
                        d.sequence = /Sequence/i.test(d.format || "");
                    } catch (e) { d.error = String(e.message || e); }
                    out.outputModules.push(d);
                }
            }
        } finally {
            try { if (r) { r.remove(); } } catch (eR) {}
            try { if (tmpComp) { tmpComp.remove(); } } catch (eC) {}
        }
        out.hint = "Extension -> template is automatic in add_to_render_queue (e.g. .mp4 -> H.264, .mov -> High Quality, .tif -> TIFF Sequence). " +
            "Formats without a template (PNG/JPEG sequence, EXR...) need a custom output module template saved in AE.";
        return out;
    });

    AEMCP.register("update_render_item", function (args) {
        notRendering();
        var r = rqItem(args.index), comp = r.comp, notes = [];
        if (args.renderSettingsTemplate) { r.applyTemplate(pickTemplate(r.templates, args.renderSettingsTemplate, "render settings")); }
        if (args.outputModuleTemplate || args.outputPath) {
            var out = applyOutput(r, args.outputModule, args);
            notes = out.notes;
        }
        applyTimeSpan(r, comp, args.timeSpan);
        if (has(args, "skipFrames")) { r.skipFrames = Number(args.skipFrames); }
        if (has(args, "comment")) { r.comment = String(args.comment); }
        if (has(args, "render")) {
            try { r.render = !!args.render; } catch (e) {
                AEMCP.fail("Cannot change the render flag of item " + args.index + " (status " + statusName(r) + "): " + e.message);
            }
        }
        var o = describeRQ(r, Number(args.index), !!args.detail, false);
        if (notes.length) { o.notes = notes; }
        return o;
    });

    AEMCP.register("remove_render_item", function (args) {
        notRendering();
        var r = rqItem(args.index);
        var d = describeRQ(r, Number(args.index), false, false);
        r.remove();
        return { removed: d, remaining: q().numItems, note: "Items after it moved up by one index." };
    });

    AEMCP.register("clear_render_queue", function (args) {
        notRendering();
        var Q = q(), removed = 0, kept = 0;
        for (var i = Q.numItems; i >= 1; i--) {
            var r = Q.item(i);
            if (args.onlyFinished && u.indexOf(DONE_STATES, statusName(r)) < 0) { kept++; continue; }
            r.remove();
            removed++;
        }
        return { removed: removed, kept: kept, remaining: Q.numItems };
    });

    AEMCP.register("start_render", function (args) {
        notRendering();
        var Q = q(), t0 = new Date().getTime();
        var only = args.only ? (u.isArray(args.only) ? args.only : [args.only]) : null;
        var rendered = withOnly(only, function () {
            var idx = queuedIndices();
            if (!idx.length) { AEMCP.fail("Nothing to render: no render queue item is queued (status QUEUED). Add one with add_to_render_queue."); }
            Q.render();
            return idx;
        });
        var items = [];
        for (var i = 0; i < rendered.length; i++) {
            if (rendered[i] <= Q.numItems) { items.push(describeRQ(Q.item(rendered[i]), rendered[i], false, true)); }
        }
        var failed = AEMCP.u.filter(items, function (o) { return o.status !== "DONE"; }).length;
        return { rendered: items.length, failed: failed, seconds: r4((new Date().getTime() - t0) / 1000), items: items };
    }, { undo: false });

    /* ------------------------------------------------------------ Media Encoder */
    function ameInstalled() {
        var roots = $.os.indexOf("Windows") >= 0 ? ["C:/Program Files/Adobe", "C:/Program Files (x86)/Adobe"] : ["/Applications"];
        for (var i = 0; i < roots.length; i++) {
            var d = new Folder(roots[i]);
            if (!d.exists) { continue; }
            var hits = d.getFiles("Adobe Media Encoder*");
            if (hits && hits.length) { return hits[hits.length - 1].fsName; }
        }
        return null;
    }
    AEMCP.register("queue_in_media_encoder", function (args) {
        notRendering();
        var Q = q(), r, idx, added = false, notes = [];
        var ame = ameInstalled();
        if (!ame) { AEMCP.fail("Adobe Media Encoder does not seem to be installed (looked in Program Files / Applications). Use start_render or render_with_aerender instead."); }
        if (has(args, "index")) {
            r = rqItem(args.index); idx = Number(args.index);
            if (args.outputPath || args.outputModuleTemplate) { notes = applyOutput(r, 1, args).notes; }
        } else {
            if (!args.outputPath) { AEMCP.fail("Pass 'outputPath' (or 'index' of an existing render queue item)."); }
            var a = addItem(args);
            r = a.item; notes = a.notes; idx = indexOfItem(r); added = true;
        }
        var desc = describeRQ(r, idx, false, false);
        if (args.validateOnly) {
            if (added) { r.remove(); }
            return { validateOnly: true, ameFolder: ame, wouldQueue: desc, notes: notes };
        }
        var sent = withOnly([idx], function () {
            if (!Q.canQueueInAME) { AEMCP.fail("After Effects reports it cannot queue in Media Encoder right now (no queued items)."); }
            try {
                Q.queueInAME(!!args.startImmediately);
            } catch (e) {
                AEMCP.fail("queueInAME failed (is Adobe Media Encoder installed and the same version family?): " + (e.message || e));
            }
            return true;
        });
        return { queued: sent, startImmediately: !!args.startImmediately, ameFolder: ame, item: describeRQ(r, idx, false, false),
            notes: notes, note: "Media Encoder renders in the background; After Effects stays usable." };
    });

    /* ------------------------------------------------------------ aerender preparation (used by the local render_with_aerender tool) */
    AEMCP.register("render_aerender_prepare", function (args) {
        var p = AEMCP.proj();
        var comp = AEMCP.getComp(args.comp), dupes = 0, i;
        for (i = 1; i <= p.numItems; i++) { if (p.item(i) instanceof CompItem && p.item(i).name === comp.name) { dupes++; } }
        if (dupes > 1) { AEMCP.fail("aerender selects comps by name, and " + dupes + " comps are named '" + comp.name + "'. Rename one first."); }
        var saved = null;
        if (args.saveFirst) {
            if (typeof args.saveFirst === "string") {
                var f = fileFrom(args.saveFirst, "saveFirst");
                if (extOf(f.fsName) !== "aep") { f = new File(f.fsName + ".aep"); }
                ensureParent(f);
                p.save(f);
                saved = f.fsName;
            } else {
                if (!p.file) { AEMCP.fail("The project has never been saved. Pass saveFirst as an absolute .aep path."); }
                p.save();
                saved = p.file.fsName;
            }
        }
        if (!p.file) { AEMCP.fail("aerender renders a saved project file, but this project is unsaved. Pass saveFirst: '<path>.aep'."); }
        if (p.dirty) { AEMCP.fail("The project has unsaved changes, and aerender would render the old file. Pass saveFirst: true (save in place) or a path."); }
        return { projectPath: p.file.fsName, saved: saved, comp: comp.name, compId: comp.id, frameRate: comp.frameRate,
            duration: comp.duration, frames: Math.round(comp.duration * comp.frameRate),
            workAreaStartFrame: Math.round(comp.workAreaStart * comp.frameRate),
            workAreaFrames: Math.round(comp.workAreaDuration * comp.frameRate), aeVersion: app.version };
    }, { undo: false });

    /* export_mogrt lives in the workflow module (with the Essential Graphics tools). */
}());
