/* comp module - composition-level tools (create, inspect, settings, duplicate, precompose, resize, crop, time). */
(function () {
    var u = AEMCP.u;

    /* ------------------------------------------------------------------ helpers */
    var PRESETS = {
        "1080p": [1920, 1080], "hd": [1920, 1080], "fullhd": [1920, 1080], "720p": [1280, 720],
        "4k": [3840, 2160], "uhd": [3840, 2160], "2160p": [3840, 2160], "dci4k": [4096, 2160], "2k": [2048, 1080],
        "1440p": [2560, 1440], "8k": [7680, 4320], "480p": [854, 480],
        "instagramsquare": [1080, 1080], "square": [1080, 1080], "instagramportrait": [1080, 1350],
        "instagramstory": [1080, 1920], "instagramreel": [1080, 1920], "youtubeshort": [1080, 1920], "tiktok": [1080, 1920],
        "vertical": [1080, 1920], "story": [1080, 1920], "youtube": [1920, 1080], "twitter": [1280, 720],
        "facebookcover": [1640, 624], "linkedin": [1920, 1080]
    };
    var PRESET_NAMES = "1080p, 720p, 4k/uhd, dci4k, 2k, 1440p, 8k, 480p, instagram_square, instagram_portrait, " +
        "instagram_story, instagram_reel, youtube_short, tiktok, vertical, youtube, twitter, facebook_cover";

    var RENDERER_ALIASES = {
        "classic3d": "ADBE Advanced 3d", "classic": "ADBE Advanced 3d",
        "advanced3d": "ADBE Calder", "advanced": "ADBE Calder",
        "cinema4d": "ADBE Ernst", "c4d": "ADBE Ernst"
    };
    var RENDERER_LABELS = { "ADBE Advanced 3d": "Classic 3D", "ADBE Calder": "Advanced 3D", "ADBE Ernst": "Cinema 4D" };

    function r4(n) { return u.round(n, 4); }
    function has(o, k) { return u.has(o, k); }
    function frameEps(c) { return 0.5 / (c.frameRate || 30); }

    function checkDim(v, label) {
        var n = Math.round(Number(v));
        if (isNaN(n) || n < 4 || n > 30000) { AEMCP.fail(label + " must be an integer from 4 to 30000 (got " + v + ")."); }
        return n;
    }
    function checkRange(v, lo, hi, label) {
        var n = Number(v);
        if (isNaN(n) || n < lo || n > hi) { AEMCP.fail(label + " must be between " + lo + " and " + hi + " (got " + v + ")."); }
        return n;
    }
    /** time parsing that also works before a comp exists */
    function timeFor(fps, v) { return AEMCP.time({ frameRate: fps, time: 0 }, v); }

    function rendererLabel(r) { return RENDERER_LABELS[r] || r; }

    function describeFull(c) {
        var o = AEMCP.describeComp(c);
        o.frameDuration = r4(c.frameDuration);
        o.shutterPhase = c.shutterPhase;
        o.motionBlurSamplesPerFrame = c.motionBlurSamplesPerFrame;
        o.motionBlurAdaptiveSampleLimit = c.motionBlurAdaptiveSampleLimit;
        o.draft3d = c.draft3d;
        o.preserveNestedFrameRate = c.preserveNestedFrameRate;
        o.preserveNestedResolution = c.preserveNestedResolution;
        o.hideShyLayers = c.hideShyLayers;
        try { o.rendererName = rendererLabel(c.renderer); } catch (e1) {}
        try { o.dropFrame = c.dropFrame; } catch (e2) {}
        o.usedIn = c.usedIn.length;
        try { o.numMarkers = c.markerProperty.numKeys; } catch (e3) {}
        return o;
    }

    function compSummary(c) {
        return { id: c.id, name: c.name, path: AEMCP.itemPath(c), width: c.width, height: c.height,
            frameRate: r4(c.frameRate), duration: r4(c.duration), numLayers: c.numLayers, usedIn: c.usedIn.length };
    }

    function layerBrief(L) {
        var o = { index: L.index, name: L.name, type: AEMCP.layerType(L), inPoint: r4(L.inPoint), outPoint: r4(L.outPoint),
            parent: L.parent ? L.parent.index : null, enabled: L.enabled };
        try { if (L.source) { o.source = { id: L.source.id, name: L.source.name }; } } catch (e) {}
        return o;
    }

    function isFolder(x) { return x instanceof FolderItem; }
    /** AVItem is not a global constructor in AE's ExtendScript, so test the concrete classes. */
    function isAV(x) { return x instanceof CompItem || x instanceof FootageItem; }

    /** Resolve a folder; with create=true, a missing "A/B" path is created under the project root. */
    function resolveFolder(ref, create) {
        if (ref === undefined || ref === null || ref === "") { return null; }
        if (ref === "/" || ref === "root") { return app.project.rootFolder; }
        var it = null;
        try { it = AEMCP.getItem(ref, isFolder); } catch (e) { it = null; }
        if (it && it instanceof FolderItem) { return it; }
        if (it && !(it instanceof FolderItem)) { AEMCP.fail("Item '" + ref + "' is not a folder."); }
        if (!create || typeof ref !== "string") { AEMCP.fail("No project folder '" + ref + "'."); }
        var parts = String(ref).split("/"), parent = app.project.rootFolder;
        for (var i = 0; i < parts.length; i++) {
            var nm = u.trim(parts[i]), found = null;
            if (nm === "") { continue; }
            for (var j = 1; j <= parent.numItems; j++) {
                if (parent.item(j) instanceof FolderItem && parent.item(j).name === nm) { found = parent.item(j); break; }
            }
            if (!found) { found = app.project.items.addFolder(nm); found.parentFolder = parent; }
            parent = found;
        }
        return parent;
    }

    function isInside(item, folder) {
        var f = item.parentFolder;
        while (f) {
            if (f === folder || f.id === folder.id) { return true; }
            if (f === app.project.rootFolder) { break; }
            f = f.parentFolder;
        }
        return false;
    }

    function allComps() {
        var out = [], p = AEMCP.proj();
        for (var i = 1; i <= p.numItems; i++) { if (p.item(i) instanceof CompItem) { out.push(p.item(i)); } }
        return out;
    }

    /** Unlock all layers; returns a restore function. */
    function unlockAll(c) {
        var locked = [];
        for (var i = 1; i <= c.numLayers; i++) { if (c.layer(i).locked) { locked.push(c.layer(i)); c.layer(i).locked = false; } }
        return function () { for (var k = 0; k < locked.length; k++) { try { locked[k].locked = true; } catch (e) {} } };
    }

    /** Add delta (array) to a property: every keyframe if animated, else the static value. */
    function offsetProp(p, delta) {
        function add(v) {
            if (!u.isArray(v)) { return v + delta[0]; }
            var out = v.slice(0);
            for (var i = 0; i < out.length && i < delta.length; i++) { out[i] += delta[i]; }
            return out;
        }
        if (p.numKeys > 0) {
            for (var k = 1; k <= p.numKeys; k++) { p.setValueAtKey(k, add(p.keyValue(k))); }
        } else {
            p.setValue(add(p.value));
        }
    }

    function scaleProp(p, f) {
        if (!p) { return; }
        if (p.numKeys > 0) {
            for (var k = 1; k <= p.numKeys; k++) { p.setValueAtKey(k, p.keyValue(k) * f); }
        } else {
            p.setValue(p.value * f);
        }
    }

    function shiftCompMarkers(c, dt) {
        var mp = null;
        try { mp = c.markerProperty; } catch (e) { return 0; }
        if (!mp || mp.numKeys === 0 || dt === 0) { return 0; }
        var keep = [], k;
        for (k = 1; k <= mp.numKeys; k++) { keep.push({ t: mp.keyTime(k), v: mp.keyValue(k) }); }
        for (k = mp.numKeys; k >= 1; k--) { mp.removeKey(k); }
        for (k = 0; k < keep.length; k++) { mp.setValueAtTime(keep[k].t + dt, keep[k].v); }
        return keep.length;
    }

    /* ------------------------------------------------------------------ create / list / info */
    AEMCP.register("create_comp", function (args) {
        var w = 1920, h = 1080;
        if (has(args, "preset")) {
            var pr = PRESETS[u.norm(args.preset)];
            if (!pr) { AEMCP.fail("Unknown preset '" + args.preset + "'. Valid: " + PRESET_NAMES + "."); }
            w = pr[0]; h = pr[1];
        }
        if (has(args, "width")) { w = args.width; }
        if (has(args, "height")) { h = args.height; }
        w = checkDim(w, "width"); h = checkDim(h, "height");
        var pa = has(args, "pixelAspect") ? checkRange(args.pixelAspect, 0.01, 100, "pixelAspect") : 1;
        var fps = has(args, "frameRate") ? checkRange(args.frameRate, 1, 999, "frameRate") : 30;
        var dur = has(args, "duration") ? timeFor(fps, args.duration) : 10;
        checkRange(dur, 1 / fps, 10800, "duration (seconds)");
        var name = has(args, "name") ? String(args.name) : "Comp " + (allComps().length + 1);
        var folder = resolveFolder(args.folder, true);
        var c = AEMCP.proj().items.addComp(name, w, h, pa, dur, fps);
        if (has(args, "bgColor")) { c.bgColor = AEMCP.color(args.bgColor); }
        if (folder) { c.parentFolder = folder; }
        if (args.open) { c.openInViewer(); }
        return describeFull(c);
    });

    AEMCP.register("list_comps", function (args) {
        var comps = allComps(), out = [], total = 0, i;
        var folder = has(args, "folder") ? resolveFolder(args.folder, false) : null;
        var nf = has(args, "name") ? String(args.name).toLowerCase() : null;
        var limit = has(args, "limit") ? Number(args.limit) : 200;
        for (i = 0; i < comps.length; i++) {
            var c = comps[i];
            if (nf && c.name.toLowerCase().indexOf(nf) < 0) { continue; }
            if (folder && !isInside(c, folder)) { continue; }
            if (args.unusedOnly && c.usedIn.length > 0) { continue; }
            total++;
            if (out.length < limit) { out.push(compSummary(c)); }
        }
        return { total: total, returned: out.length, comps: out };
    }, { undo: false });

    AEMCP.register("get_comp_info", function (args) {
        var c = AEMCP.getComp(args.comp);
        var o = describeFull(c);
        try { o.renderers = AEMCP.u.map(c.renderers, function (r) { return { id: r, label: rendererLabel(r) }; }); } catch (e) {}
        var limit = has(args, "layerLimit") ? Number(args.layerLimit) : 100;
        o.layers = [];
        for (var i = 1; i <= c.numLayers && i <= limit; i++) { o.layers.push(layerBrief(c.layer(i))); }
        if (c.numLayers > limit) { o.layersTruncated = c.numLayers - limit; }
        o.usedInComps = AEMCP.u.map(c.usedIn, function (p) { return { id: p.id, name: p.name }; });
        return o;
    }, { undo: false });

    /* ------------------------------------------------------------------ settings */
    AEMCP.register("set_comp_settings", function (args) {
        var c = AEMCP.getComp(args.comp), changed = [], v;
        function set(key, fn) {
            if (!has(args, key)) { return; }
            try { fn(args[key]); } catch (e) {
                AEMCP.fail("Could not set '" + key + "': " + (e.aemcp ? e.message : e.toString()) +
                    (changed.length ? " (already applied: " + changed.join(", ") + ")" : ""));
            }
            changed.push(key);
        }
        set("name", function (x) { c.name = String(x); });
        set("width", function (x) { c.width = checkDim(x, "width"); });
        set("height", function (x) { c.height = checkDim(x, "height"); });
        set("pixelAspect", function (x) { c.pixelAspect = checkRange(x, 0.01, 100, "pixelAspect"); });
        set("frameRate", function (x) { c.frameRate = checkRange(x, 1, 999, "frameRate"); });
        set("duration", function (x) { c.duration = checkRange(AEMCP.time(c, x), c.frameDuration, 10800, "duration (seconds)"); });
        set("bgColor", function (x) { c.bgColor = AEMCP.color(x); });
        set("motionBlur", function (x) { c.motionBlur = !!x; });
        set("shutterAngle", function (x) { c.shutterAngle = checkRange(x, 0, 720, "shutterAngle"); });
        set("shutterPhase", function (x) { c.shutterPhase = checkRange(x, -360, 360, "shutterPhase"); });
        set("motionBlurSamplesPerFrame", function (x) { c.motionBlurSamplesPerFrame = Math.round(checkRange(x, 2, 64, "motionBlurSamplesPerFrame")); });
        set("motionBlurAdaptiveSampleLimit", function (x) { c.motionBlurAdaptiveSampleLimit = Math.round(checkRange(x, 16, 256, "motionBlurAdaptiveSampleLimit")); });
        set("frameBlending", function (x) { c.frameBlending = !!x; });
        set("draft3d", function (x) { c.draft3d = !!x; });
        set("renderer", function (x) {
            var want = RENDERER_ALIASES[u.norm(x)] || String(x), list = c.renderers, ok = false;
            for (var i = 0; i < list.length; i++) { if (list[i] === want || list[i].toLowerCase() === want.toLowerCase()) { want = list[i]; ok = true; } }
            if (!ok) {
                AEMCP.fail("Unknown renderer '" + x + "'. Valid: " + AEMCP.u.map(list, function (r) { return r + " (" + rendererLabel(r) + ")"; }).join(", ") +
                    ". Aliases: classic3d, advanced3d, cinema4d.");
            }
            c.renderer = want;
        });
        set("resolutionFactor", function (x) {
            var map = { full: 1, half: 2, third: 3, quarter: 4 };
            if (typeof x === "string") {
                if (!map[x.toLowerCase()]) { AEMCP.fail("resolutionFactor must be full|half|third|quarter, a number, or [x,y]."); }
                x = map[x.toLowerCase()];
            }
            if (!u.isArray(x)) { x = [x, x]; }
            c.resolutionFactor = [Math.round(checkRange(x[0], 1, 99, "resolutionFactor")), Math.round(checkRange(x[1], 1, 99, "resolutionFactor"))];
        });
        set("displayStartTime", function (x) { c.displayStartTime = AEMCP.time(c, x); });
        set("preserveNestedFrameRate", function (x) { c.preserveNestedFrameRate = !!x; });
        set("preserveNestedResolution", function (x) { c.preserveNestedResolution = !!x; });
        set("hideShyLayers", function (x) { c.hideShyLayers = !!x; });
        set("dropFrame", function (x) { c.dropFrame = !!x; });
        if (!changed.length) { AEMCP.fail("Nothing to change: pass at least one setting (e.g. width, duration, frameRate, motionBlur, renderer)."); }
        v = describeFull(c);
        return { changed: changed, comp: v };
    });

    /* ------------------------------------------------------------------ duplicate / open / time */
    function deepDuplicate(c, map, suffix, created) {
        var d = c.duplicate();
        if (suffix !== null) { d.name = c.name + suffix; }
        map[c.id] = d;
        created.push({ originalId: c.id, original: c.name, id: d.id, name: d.name });
        for (var i = 1; i <= d.numLayers; i++) {
            var L = d.layer(i);
            if (L instanceof AVLayer && L.source instanceof CompItem) {
                var nd = map[L.source.id] || deepDuplicate(L.source, map, suffix, created);
                var wasLocked = L.locked;
                if (wasLocked) { L.locked = false; }
                L.replaceSource(nd, false);
                if (wasLocked) { L.locked = true; }
            }
        }
        return d;
    }

    AEMCP.register("duplicate_comp", function (args) {
        var c = AEMCP.getComp(args.comp), d, created = [];
        if (args.deep) {
            var suffix = has(args, "nestedSuffix") ? String(args.nestedSuffix) : null;
            d = deepDuplicate(c, {}, suffix, created);
        } else {
            d = c.duplicate();
        }
        if (has(args, "newName")) { d.name = String(args.newName); }
        if (has(args, "folder")) { d.parentFolder = resolveFolder(args.folder, true); }
        var o = { comp: describeFull(d) };
        if (args.deep) { created[0].name = d.name; o.duplicated = created; }
        return o;
    });

    AEMCP.register("open_comp", function (args) {
        var c = AEMCP.getComp(args.comp);
        var v = c.openInViewer();
        try { if (v) { v.setActive(); } } catch (e) {}
        if (has(args, "time")) { c.time = AEMCP.time(c, args.time); }
        var a = app.project.activeItem;
        return { opened: true, active: !!(a && a.id === c.id), comp: AEMCP.describeComp(c) };
    }, { undo: false });

    AEMCP.register("set_current_time", function (args) {
        var c = AEMCP.getComp(args.comp);
        if (!has(args, "time")) { AEMCP.fail("'time' is required."); }
        var t = AEMCP.time(c, args.time);
        if (t < 0 || t > c.duration) { AEMCP.fail("Time " + t + "s is outside the comp (0 to " + r4(c.duration) + "s)."); }
        c.time = t;
        return { time: r4(c.time), frame: Math.round(c.time * c.frameRate), comp: c.name };
    }, { undo: false });

    AEMCP.register("set_work_area", function (args) {
        var c = AEMCP.getComp(args.comp);
        var s = has(args, "start") ? AEMCP.time(c, args.start) : c.workAreaStart;
        var d;
        if (has(args, "end")) { d = AEMCP.time(c, args.end) - s; }
        else if (has(args, "duration")) { d = AEMCP.time(c, args.duration); }
        else if (has(args, "start")) { d = Math.min(c.workAreaStart + c.workAreaDuration, c.duration) - s; }
        else { AEMCP.fail("Pass start, end and/or duration."); }
        if (s < 0 || s >= c.duration) { AEMCP.fail("Work area start " + r4(s) + "s must be within 0..." + r4(c.duration) + "s."); }
        if (d < c.frameDuration - 1e-6) { AEMCP.fail("Work area must be at least one frame long (got " + r4(d) + "s); end must be after start."); }
        if (s + d > c.duration + 1e-6) { AEMCP.fail("Work area end " + r4(s + d) + "s is past the comp end (" + r4(c.duration) + "s)."); }
        /* set start first (AE shrinks the duration to fit), then the duration. Shrinking the duration to one
           frame before moving the start makes AE 26 misplace the start, so don't. */
        c.workAreaStart = s;
        c.workAreaDuration = Math.min(d, c.duration - s);
        if (Math.abs(c.workAreaStart - s) > 1e-4) { c.workAreaStart = s; c.workAreaDuration = Math.min(d, c.duration - s); }
        return { workAreaStart: r4(c.workAreaStart), workAreaEnd: r4(c.workAreaStart + c.workAreaDuration),
            workAreaDuration: r4(c.workAreaDuration), comp: c.name };
    });

    AEMCP.register("trim_comp_to_work_area", function (args) {
        var c = AEMCP.getComp(args.comp);
        var s = c.workAreaStart, d = c.workAreaDuration, i;
        var restore = unlockAll(c);
        try {
            if (s !== 0) { for (i = 1; i <= c.numLayers; i++) { c.layer(i).startTime = c.layer(i).startTime - s; } }
            c.workAreaStart = 0;
            c.duration = d;
            c.workAreaDuration = d;
        } finally { restore(); }
        var markers = args.shiftMarkers === false ? 0 : shiftCompMarkers(c, -s);
        return { trimmedFrom: r4(s), newDuration: r4(c.duration), layersShifted: s !== 0 ? c.numLayers : 0,
            markersShifted: markers, comp: AEMCP.describeComp(c) };
    });

    /* ------------------------------------------------------------------ precompose / from footage */
    AEMCP.register("precompose", function (args) {
        var c = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(c, args.layers);
        var idx = AEMCP.u.map(layers, function (L) { return L.index; });
        idx.sort(function (a, b) { return a - b; });
        var move = args.moveAllAttributes !== false;
        if (!move && idx.length !== 1) { AEMCP.fail("moveAllAttributes=false (leave attributes) works with exactly one layer; got " + idx.length + "."); }
        var name = has(args, "name") ? String(args.name) : c.layer(idx[0]).name + " Comp";
        var nc = c.layers.precompose(idx, name, move);
        var pl = c.layer(idx[0]);
        if (has(args, "folder")) { nc.parentFolder = resolveFolder(args.folder, true); }
        if (args.openNew) { nc.openInViewer(); }
        return { newComp: describeFull(nc), precompLayer: AEMCP.describeLayer(pl), comp: { id: c.id, name: c.name, numLayers: c.numLayers } };
    });

    function collectAV(refs) {
        var out = [];
        if (!u.isArray(refs)) { refs = [refs]; }
        for (var i = 0; i < refs.length; i++) {
            var it = AEMCP.getItem(refs[i]);
            if (it instanceof FolderItem) {
                for (var j = 1; j <= it.numItems; j++) { if (isAV(it.item(j))) { out.push(it.item(j)); } }
            } else if (isAV(it)) {
                out.push(it);
            } else {
                AEMCP.fail("Item '" + it.name + "' is not footage, a solid or a comp.");
            }
        }
        if (!out.length) { AEMCP.fail("No footage items found in 'items'."); }
        return out;
    }
    function isStillItem(it) {
        try { if (it instanceof FootageItem && it.mainSource.isStill) { return true; } } catch (e) {}
        return !(it.duration > 0);
    }
    function baseName(n) { return String(n).replace(/\.[A-Za-z0-9]{2,5}$/, ""); }

    AEMCP.register("create_comp_from_footage", function (args) {
        var items = collectAV(args.items), mode = args.mode || "single", i;
        var fpsFallback = has(args, "frameRate") ? checkRange(args.frameRate, 1, 999, "frameRate") : 30;
        var stillDur = has(args, "stillDuration") ? timeFor(fpsFallback, args.stillDuration) : 5;
        var folder = resolveFolder(args.folder, true);
        var made = [];
        function dimsOf(list) {
            for (var k = 0; k < list.length; k++) { if (list[k].hasVideo && list[k].width > 0) { return [list[k].width, list[k].height, list[k].pixelAspect]; } }
            return [1920, 1080, 1];
        }
        function fpsOf(list) {
            if (has(args, "frameRate")) { return fpsFallback; }
            for (var k = 0; k < list.length; k++) { if (!isStillItem(list[k]) && list[k].frameRate > 0) { return list[k].frameRate; } }
            return fpsFallback;
        }
        function durOf(it) { return isStillItem(it) ? stillDur : it.duration; }
        function make(name, list, sequence) {
            var dm = dimsOf(list), fps = fpsOf(list);
            var w = has(args, "width") ? args.width : dm[0], h = has(args, "height") ? args.height : dm[1];
            var overlap = has(args, "overlap") ? timeFor(fps, args.overlap) : 0, total = 0, k;
            if (sequence) {
                for (k = 0; k < list.length; k++) { total += durOf(list[k]); }
                total -= overlap * (list.length - 1);
            } else {
                for (k = 0; k < list.length; k++) { total = Math.max(total, durOf(list[k])); }
            }
            if (has(args, "duration")) { total = timeFor(fps, args.duration); }
            total = Math.max(total, 1 / fps);
            var c = AEMCP.proj().items.addComp(name, checkDim(w, "width"), checkDim(h, "height"), dm[2] || 1, Math.min(total, 10800), fps);
            if (folder) { c.parentFolder = folder; }
            for (k = list.length - 1; k >= 0; k--) { c.layers.add(list[k]); }
            var t = 0;
            for (k = 0; k < list.length; k++) {
                var L = c.layer(k + 1), d = durOf(list[k]);
                if (sequence) { L.startTime = t; }
                if (isStillItem(list[k])) { L.outPoint = Math.min(L.inPoint + d, c.duration); }
                if (sequence) { t += d - overlap; }
            }
            made.push(compSummary(c));
            return c;
        }
        if (mode === "single") {
            var nm = has(args, "name") ? String(args.name) : baseName(items[0].name) + (items.length > 1 ? " Comp" : "");
            var c1 = make(nm, items, !!args.sequence);
            if (args.open) { c1.openInViewer(); }
            return { mode: mode, comps: made, comp: describeFull(c1) };
        }
        if (mode !== "each") { AEMCP.fail("mode must be 'single' or 'each'."); }
        for (i = 0; i < items.length; i++) {
            make((has(args, "namePrefix") ? String(args.namePrefix) : "") + baseName(items[i].name), [items[i]], false);
        }
        return { mode: mode, count: made.length, comps: made };
    });

    /* ------------------------------------------------------------------ flowchart / usage */
    AEMCP.register("get_comp_flowchart", function (args) {
        var maxDepth = has(args, "depth") ? Number(args.depth) : 8;
        var maxNodes = has(args, "maxNodes") ? Number(args.maxNodes) : 400;
        var nodes = 0, truncated = false;
        function down(c, depth, stack) {
            nodes++;
            var node = { id: c.id, name: c.name, numLayers: c.numLayers, duration: r4(c.duration) };
            var groups = {}, order = [], footage = {}, forder = [], i;
            for (i = 1; i <= c.numLayers; i++) {
                var L = c.layer(i);
                if (!(L instanceof AVLayer) || !L.source) { continue; }
                var s = L.source, key = "k" + s.id;
                if (s instanceof CompItem) {
                    if (!groups[key]) { groups[key] = { comp: s, layers: [] }; order.push(key); }
                    groups[key].layers.push(i);
                } else if (args.includeFootage && !L.nullLayer) {
                    if (!footage[key]) { footage[key] = { id: s.id, name: s.name, type: AEMCP.itemType(s), layers: [] }; forder.push(key); }
                    footage[key].layers.push(i);
                }
            }
            if (order.length) {
                if (depth >= maxDepth || nodes >= maxNodes) {
                    node.precompsNotExpanded = order.length;
                    truncated = true;
                } else {
                    node.precomps = [];
                    for (i = 0; i < order.length; i++) {
                        var g = groups[order[i]];
                        if (u.indexOf(stack, g.comp.id) >= 0) { node.precomps.push({ id: g.comp.id, name: g.comp.name, cycle: true }); continue; }
                        var child = down(g.comp, depth + 1, stack.concat([g.comp.id]));
                        child.layers = g.layers;
                        node.precomps.push(child);
                    }
                }
            }
            if (forder.length) { node.footage = AEMCP.u.map(forder, function (k) { return footage[k]; }); }
            return node;
        }
        function up(c, depth, stack) {
            var users = c.usedIn, out = [];
            for (var i = 0; i < users.length; i++) {
                var p = users[i], o = { id: p.id, name: p.name };
                if (u.indexOf(stack, p.id) >= 0) { o.cycle = true; }
                else if (depth >= maxDepth) { if (p.usedIn.length) { o.usedByNotExpanded = p.usedIn.length; } }
                else { var more = up(p, depth + 1, stack.concat([p.id])); if (more.length) { o.usedBy = more; } }
                out.push(o);
            }
            return out;
        }
        if (args.project) {
            var roots = AEMCP.u.filter(allComps(), function (x) { return x.usedIn.length === 0; });
            return { roots: AEMCP.u.map(roots, function (r) { return down(r, 0, [r.id]); }), rootCount: roots.length, truncated: truncated };
        }
        var c = AEMCP.getComp(args.comp);
        var res = { tree: down(c, 0, [c.id]), usedBy: up(c, 0, [c.id]), truncated: truncated };
        return res;
    }, { undo: false });

    AEMCP.register("find_comp_usage", function (args) {
        var it = AEMCP.getItem(args.item);
        if (!isAV(it)) { AEMCP.fail("Item '" + it.name + "' is a " + AEMCP.itemType(it) + "; only comps and footage are used in comps."); }
        var users = it.usedIn, out = [], i, j;
        for (i = 0; i < users.length; i++) {
            var c = users[i], idx = [];
            for (j = 1; j <= c.numLayers; j++) {
                var L = c.layer(j);
                if (L instanceof AVLayer && L.source && L.source.id === it.id) { idx.push({ index: j, name: L.name }); }
            }
            out.push({ id: c.id, name: c.name, path: AEMCP.itemPath(c), layers: idx });
        }
        var res = { item: { id: it.id, name: it.name, type: AEMCP.itemType(it) }, usedInCount: out.length, usedIn: out };
        if (args.transitive) {
            var seen = {}, all = [], queue = users.slice(0);
            while (queue.length) {
                var q = queue.shift();
                if (seen["k" + q.id]) { continue; }
                seen["k" + q.id] = true;
                all.push({ id: q.id, name: q.name });
                for (j = 0; j < q.usedIn.length; j++) { queue.push(q.usedIn[j]); }
            }
            res.allAncestorComps = all;
        }
        return res;
    }, { undo: false });

    /* ------------------------------------------------------------------ resize / duration / crop */
    AEMCP.register("resize_comp", function (args) {
        var c = AEMCP.getComp(args.comp);
        var ow = c.width, oh = c.height, sx, sy, nw, nh;
        if (has(args, "scale")) {
            sx = sy = checkRange(args.scale, 0.001, 100, "scale");
            nw = Math.round(ow * sx); nh = Math.round(oh * sy);
        } else if (has(args, "width") && has(args, "height")) {
            nw = checkDim(args.width, "width"); nh = checkDim(args.height, "height"); sx = nw / ow; sy = nh / oh;
        } else if (has(args, "width")) {
            nw = checkDim(args.width, "width"); sx = sy = nw / ow; nh = Math.round(oh * sx);
        } else if (has(args, "height")) {
            nh = checkDim(args.height, "height"); sx = sy = nh / oh; nw = Math.round(ow * sx);
        } else {
            AEMCP.fail("Pass 'scale' (factor, e.g. 0.5) or 'width' and/or 'height'.");
        }
        checkDim(nw, "new width"); checkDim(nh, "new height");
        var sz = (sx + sy) / 2, i, cams = 0, warn = [];
        if (Math.abs(sx - sy) > 1e-6) { warn.push("Non-uniform scale (x " + r4(sx) + ", y " + r4(sy) + "): layers are squashed/stretched; cameras use the x factor."); }
        var restore = unlockAll(c);
        var nl = null;
        try {
            nl = c.layers.addNull();
            nl.name = "AEMCP_scale_null";
            nl.threeDLayer = true;
            nl.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([0, 0, 0]);
            nl.property("ADBE Transform Group").property("ADBE Position").setValue([0, 0, 0]);
            for (i = 1; i <= c.numLayers; i++) {
                var L = c.layer(i);
                if (L === nl || L.index === nl.index) { continue; }
                if (!L.parent) { L.parent = nl; }
            }
            c.width = nw; c.height = nh;
            nl.property("ADBE Transform Group").property("ADBE Scale").setValue([sx * 100, sy * 100, sz * 100]);
            if (args.scaleCameras !== false) {
                for (i = 1; i <= c.numLayers; i++) {
                    var C = c.layer(i);
                    if (!(C instanceof CameraLayer)) { continue; }
                    var co = C.property("ADBE Camera Options Group");
                    scaleProp(co.property("ADBE Camera Zoom"), sx);
                    scaleProp(co.property("ADBE Camera Focus Distance"), sx);
                    scaleProp(co.property("ADBE Camera Aperture"), sx);
                    cams++;
                }
            }
            nl.remove();
            nl = null;
        } finally {
            if (nl) { try { nl.remove(); } catch (eR) {} }
            restore();
        }
        warn.push("Effect parameters in pixels (blur radius, stroke width, etc.) are not scaled.");
        return { from: [ow, oh], to: [nw, nh], scale: [r4(sx), r4(sy)], camerasScaled: cams, notes: warn, comp: AEMCP.describeComp(c) };
    });

    function setDuration(c, nd, extend, recursive, visited, report) {
        var od = c.duration, eps = frameEps(c), i;
        visited["k" + c.id] = true;
        var waEndedAtEnd = c.workAreaStart + c.workAreaDuration >= od - eps;
        c.duration = nd;
        if (waEndedAtEnd && nd > c.workAreaStart + c.frameDuration) { c.workAreaDuration = nd - c.workAreaStart; }
        report.changed.push({ id: c.id, name: c.name, from: r4(od), to: r4(c.duration) });
        if (!extend || nd <= od) { return; }
        for (i = 1; i <= c.numLayers; i++) {
            var L = c.layer(i);
            if (L.outPoint < od - eps || L.outPoint >= nd - eps) { continue; }
            var wasLocked = L.locked;
            if (wasLocked) { L.locked = false; }
            try {
                if (recursive && L instanceof AVLayer && L.source instanceof CompItem && !L.timeRemapEnabled && !visited["k" + L.source.id]) {
                    var st = L.stretch === 0 ? 100 : L.stretch;
                    var need = (nd - L.startTime) * 100 / Math.abs(st);
                    if (need > L.source.duration + eps) { setDuration(L.source, need, extend, recursive, visited, report); }
                }
                L.outPoint = nd;
                if (Math.abs(L.outPoint - nd) > eps) {
                    report.notExtended.push({ comp: c.name, index: i, name: L.name, outPoint: r4(L.outPoint), reason: "source is shorter (footage/precomp length)" });
                } else if (c === report.root) { report.extended.push(i); }
            } catch (e) {
                report.notExtended.push({ comp: c.name, index: i, name: L.name, reason: e.toString() });
            }
            if (wasLocked) { L.locked = true; }
        }
    }

    AEMCP.register("set_comp_duration", function (args) {
        var c = AEMCP.getComp(args.comp);
        if (!has(args, "duration")) { AEMCP.fail("'duration' is required."); }
        var nd = checkRange(AEMCP.time(c, args.duration), c.frameDuration, 10800, "duration (seconds)");
        var report = { root: c, changed: [], extended: [], notExtended: [] };
        setDuration(c, nd, args.extendLayers !== false, !!args.recursive, {}, report);
        return { comp: AEMCP.describeComp(c), compsChanged: report.changed, layersExtended: report.extended, notExtended: report.notExtended };
    });

    AEMCP.register("crop_comp_to_region", function (args) {
        var c = AEMCP.getComp(args.comp);
        var left = has(args, "left") ? Number(args.left) : 0, top = has(args, "top") ? Number(args.top) : 0;
        if (!has(args, "width") || !has(args, "height")) { AEMCP.fail("'width' and 'height' of the region are required (pixels)."); }
        var nw = checkDim(args.width, "width"), nh = checkDim(args.height, "height");
        left = Math.round(left); top = Math.round(top);
        var warn = [], shifted = 0, has3d = false, i, ow = c.width, oh = c.height;
        var restore = unlockAll(c);
        try {
            for (i = 1; i <= c.numLayers; i++) {
                var L = c.layer(i);
                if (L.parent) { continue; }
                var tg = L.property("ADBE Transform Group");
                var pos = tg.property("ADBE Position");
                var is3d = (L instanceof CameraLayer) || (L instanceof LightLayer) || (L.threeDLayer === true);
                if (is3d) { has3d = true; }
                if (pos.dimensionsSeparated) {
                    offsetProp(tg.property("ADBE Position_0"), [-left]);
                    offsetProp(tg.property("ADBE Position_1"), [-top]);
                    if (tg.property("ADBE Position_0").expressionEnabled || tg.property("ADBE Position_1").expressionEnabled) { warn.push("Layer " + i + " '" + L.name + "' has a position expression; its result may not move."); }
                } else {
                    offsetProp(pos, [-left, -top, 0]);
                    if (pos.expressionEnabled) { warn.push("Layer " + i + " '" + L.name + "' has a position expression; its result may not move."); }
                }
                if (L instanceof CameraLayer || L instanceof LightLayer) {
                    var poi = tg.property("ADBE Anchor Point");
                    try { if (poi) { offsetProp(poi, [-left, -top, 0]); } } catch (eP) {}
                }
                shifted++;
            }
            c.width = nw; c.height = nh;
        } finally { restore(); }
        if (has3d && (Math.abs(left + nw / 2 - ow / 2) > 0.5 || Math.abs(top + nh / 2 - oh / 2) > 0.5)) {
            warn.push("3D layers/cameras were shifted too; for off-center crops their perspective changes slightly because the view center moves.");
        }
        return { region: { left: left, top: top, width: nw, height: nh }, layersShifted: shifted, notes: warn, comp: AEMCP.describeComp(c) };
    });

    AEMCP.register("get_comp_layers_at_time", function (args) {
        var c = AEMCP.getComp(args.comp);
        var t = AEMCP.time(c, args.time), anySolo = false, i, out = [];
        for (i = 1; i <= c.numLayers; i++) { if (c.layer(i).solo) { anySolo = true; break; } }
        for (i = 1; i <= c.numLayers; i++) {
            var L = c.layer(i);
            var a = Math.min(L.inPoint, L.outPoint), b = Math.max(L.inPoint, L.outPoint);
            if (t < a - 1e-9 || t >= b - 1e-9) { continue; }
            var visible = L.enabled && (!anySolo || L.solo);
            try { if (L.guideLayer) { visible = false; } } catch (e) {}
            if (L instanceof CameraLayer || L instanceof LightLayer) { visible = false; }
            try { if (L instanceof AVLayer && (L.nullLayer || !L.hasVideo)) { visible = false; } } catch (e2) {}
            if (args.onlyVisible && !visible) { continue; }
            var o = layerBrief(L);
            o.rendered = visible;
            out.push(o);
        }
        return { time: r4(t), frame: Math.round(t * c.frameRate), comp: c.name, count: out.length, numLayers: c.numLayers, layers: out };
    }, { undo: false });
}());
