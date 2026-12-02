/* workflow module - app commands (undo/redo/menu), selection, audits, batch renaming, project organization,
   Essential Graphics and control layers. ES3 only. */
(function () {

    /* ------------------------------------------------------------------ helpers */
    function now() { return new Date().getTime(); }
    function compBrief(c) { return { id: c.id, name: c.name }; }
    function layerBrief(L) {
        var o = { index: L.index, name: L.name, type: AEMCP.layerType(L) };
        try { o.id = L.id; } catch (e) {}
        return o;
    }
    function itemBrief(it) { return { id: it.id, name: it.name, type: AEMCP.itemType(it), path: AEMCP.itemPath(it) }; }
    function allComps() {
        var p = AEMCP.proj(), out = [], i;
        for (i = 1; i <= p.numItems; i++) { if (p.item(i) instanceof CompItem) { out.push(p.item(i)); } }
        return out;
    }
    function escapeRe(s) {
        return String(s).replace(/[\\\^\$\.\*\+\?\(\)\[\]\{\}\|\/]/g, function (m) { return "\\" + m; });
    }
    function escJs(s) { return String(s).replace(/\\/g, "\\\\").replace(/"/g, "\\\""); }
    /** Text matcher. "/re/flags" strings or regex=true -> RegExp; otherwise substring (case-insensitive unless caseSensitive). */
    function makeMatcher(pattern, regex, caseSensitive) {
        if (pattern === undefined || pattern === null || pattern === "") { return null; }
        var s = String(pattern), m = s.match(/^\/(.+)\/([gimy]*)$/), re;
        try {
            if (m) { re = new RegExp(m[1], m[2].replace(/g/g, "")); }
            else if (regex) { re = new RegExp(s, caseSensitive ? "" : "i"); }
        } catch (e) { AEMCP.fail("Invalid regular expression '" + s + "': " + e.message); }
        if (re) { return function (t) { return re.test(String(t)); }; }
        if (caseSensitive) { return function (t) { return String(t).indexOf(s) >= 0; }; }
        var low = s.toLowerCase();
        return function (t) { return String(t).toLowerCase().indexOf(low) >= 0; };
    }
    function toArray(v) { if (v === undefined || v === null) { return []; } return AEMCP.u.isArray(v) ? v : [v]; }

    /** Visit every leaf property under group. cb(prop) returning true stops the walk. state: {deadline, maxDepth, stop, truncated} */
    function walkProps(group, depth, state, cb) {
        var n = 0;
        try { n = group.numProperties; } catch (e) { return; }
        for (var i = 1; i <= n; i++) {
            if (state.stop) { return; }
            if (state.deadline && now() > state.deadline) { state.truncated = true; state.stop = true; return; }
            var p = null;
            try { p = group.property(i); } catch (e1) { p = null; }
            if (!p) { continue; }
            var leaf = false;
            try { leaf = p.propertyType === PropertyType.PROPERTY; } catch (e2) { continue; }
            if (leaf) { if (cb(p)) { state.stop = true; return; } }
            else if (depth < state.maxDepth) { walkProps(p, depth + 1, state, cb); }
        }
    }
    function hasExpr(p) {
        try { return p.canSetExpression && p.expression !== ""; } catch (e) { return false; }
    }
    /** Collect expression errors of one layer into out. Reading .value forces AE to evaluate the expression. */
    function layerExprErrors(comp, L, state, out, limit) {
        walkProps(L, 1, state, function (p) {
            if (!hasExpr(p)) { return false; }
            state.checked++;
            try { var v = p.value; v = null; } catch (eV) {}
            var err = "";
            try { err = p.expressionError; } catch (eE) {}
            if (err) {
                if (out.length >= limit) { state.limited = true; return true; }
                var ex = String(p.expression);
                out.push({ comp: compBrief(comp), layer: layerBrief(L), path: AEMCP.propPath(p), error: String(err),
                    expressionEnabled: p.expressionEnabled, expression: ex.length > 200 ? ex.substr(0, 200) + "..." : ex });
            }
            return false;
        });
    }
    function knownEffects() {
        var set = {}, list = app.effects;
        for (var i = 0; i < list.length; i++) { set[list[i].matchName] = true; }
        return set;
    }

    /* ------------------------------------------------------------------ undo / redo / menu commands */
    // NOTE: app.findMenuCommandId("Undo") returns Edit > Purge > Undo (2371) in AE 26, NOT the Undo command.
    // So undo/redo use the fixed ids 16 (Edit > Undo) and 2035 (Edit > Redo).
    var UNDO_ID = 16, REDO_ID = 2035;

    function stepCommand(id, args, label) {
        if (!app.project) { AEMCP.fail("No project open."); }
        var steps = args.steps === undefined ? 1 : Math.floor(Number(args.steps));
        if (!(steps >= 1 && steps <= 100)) { AEMCP.fail("'steps' must be 1..100."); }
        for (var i = 0; i < steps; i++) { app.executeCommand(id); }
        return { command: label, commandId: id, steps: steps, projectDirty: app.project.dirty };
    }
    AEMCP.register("undo", function (args) { return stepCommand(UNDO_ID, args, "undo"); }, { undo: false });
    AEMCP.register("redo", function (args) { return stepCommand(REDO_ID, args, "redo"); }, { undo: false });

    // names (normalized: lowercase, trailing dots/ellipsis removed) that quit, replace the project or open dialogs
    var MENU_DENY = ["quit", "exit", "new project", "open project", "open recent", "close project", "close", "revert",
        "save", "save as", "save a copy", "increment and save", "new team project", "open team project", "import",
        "import file", "multiple files", "run script file", "browse", "find", "project settings", "preferences",
        "general", "all memory & disk cache", "all memory", "undo purge", "export", "collect files"];
    function normMenuName(s) {
        return AEMCP.u.trim(String(s).toLowerCase().replace(/(\.\.\.|\u2026)$/, ""));
    }
    function deniedIds() {
        var ids = { 1: "Exit/Quit", 2: "New Project", 3: "Open Project...", 5: "Save", 6: "Save As...", 7: "Revert", 3154: "Close Project" };
        var names = ["Quit", "Exit", "New Project", "Open Project...", "Close Project", "Save", "Save As...", "Revert",
            "Save a Copy...", "Increment and Save", "Collect Files...", "All Memory & Disk Cache...", "Project Settings..."];
        for (var i = 0; i < names.length; i++) {
            var id = 0;
            try { id = app.findMenuCommandId(names[i]); } catch (e) {}
            if (id) { ids[id] = names[i]; }
        }
        return ids;
    }

    AEMCP.register("find_menu_command", function (args) {
        var names = toArray(args.names || args.name);
        if (!names.length) { AEMCP.fail("Pass 'names': menu item names exactly as shown in the English menus, e.g. ['Deselect All']."); }
        return { commands: AEMCP.u.map(names, function (n) {
            var id = 0;
            try { id = app.findMenuCommandId(String(n)); } catch (e) {}
            var o = { name: String(n), id: id, found: id > 0 };
            var k = normMenuName(n);
            if (k === "undo") { o.note = "findMenuCommandId('Undo') resolves to Edit > Purge > Undo; the Edit > Undo id is 16 (use the undo tool)."; }
            if (k === "redo") { o.note = "Edit > Redo id is 2035 (use the redo tool)."; }
            return o;
        }) };
    }, { undo: false });

    AEMCP.register("execute_menu_command", function (args) {
        var id = 0, name = args.name, force = !!args.force, deny;
        if (args.id === undefined && (name === undefined || name === "")) { AEMCP.fail("Pass 'name' (menu text) or 'id' (command id)."); }
        if (name !== undefined && name !== null && name !== "") {
            var k = normMenuName(name);
            if (k === "undo") { id = UNDO_ID; }
            else if (k === "redo") { id = REDO_ID; }
            else {
                if (!force) {
                    if (/(\.\.\.|\u2026)\s*$/.test(String(name))) {
                        AEMCP.fail("Refused '" + name + "': commands ending with '...' open a dialog, which would freeze After Effects " +
                            "until someone clicks it. Use a dedicated tool instead, or pass force:true if you are sure no dialog appears.");
                    }
                    if (AEMCP.u.indexOf(MENU_DENY, k) >= 0) {
                        AEMCP.fail("Refused '" + name + "': it quits, replaces/saves the project or opens a dialog. Pass force:true to run it anyway.");
                    }
                }
                id = app.findMenuCommandId(String(name));
                if (!id) { AEMCP.fail("No menu command named '" + name + "'. Use the exact English menu text (case-sensitive), e.g. 'Deselect All', 'Center Anchor Point in Layer Content'."); }
            }
        } else {
            id = Math.floor(Number(args.id));
            if (!(id > 0)) { AEMCP.fail("'id' must be a positive integer."); }
        }
        if (!force) {
            deny = deniedIds();
            if (deny[id]) { AEMCP.fail("Refused command id " + id + " (" + deny[id] + "): it quits, replaces/saves the project or opens a dialog. Pass force:true to run it anyway."); }
        }
        app.executeCommand(id);
        var out = { executed: true, id: id, name: name === undefined ? null : name };
        try { out.activeItem = app.project.activeItem ? itemBrief(app.project.activeItem) : null; } catch (e) {}
        return out;
    });

    /* ------------------------------------------------------------------ selection */
    AEMCP.register("get_selection", function (args) {
        var p = AEMCP.proj(), comp = null, out = {}, i, j, maxProps = args.limit === undefined ? 100 : Number(args.limit);
        if (args.comp !== undefined && args.comp !== null && args.comp !== "") { comp = AEMCP.getComp(args.comp); }
        else if (p.activeItem instanceof CompItem) { comp = p.activeItem; }
        out.activeItem = p.activeItem ? itemBrief(p.activeItem) : null;
        out.comp = comp ? compBrief(comp) : null;
        out.selectedLayers = [];
        out.selectedProperties = [];
        if (comp) {
            var sl = comp.selectedLayers;
            for (i = 0; i < sl.length; i++) { out.selectedLayers.push(args.detail ? AEMCP.describeLayer(sl[i]) : layerBrief(sl[i])); }
            var sp = comp.selectedProperties;
            for (i = 0; i < sp.length && out.selectedProperties.length < maxProps; i++) {
                var pr = sp[i], L = null, o;
                try { L = pr.propertyGroup(pr.propertyDepth); } catch (e) {}
                o = { layer: L ? { index: L.index, name: L.name } : null, path: AEMCP.propPath(pr), name: pr.name, matchName: pr.matchName,
                    kind: AEMCP.enumName(PropertyType, pr.propertyType) };
                if (AEMCP.isLeaf(pr)) {
                    var keys = [];
                    try {
                        var sk = pr.selectedKeys;
                        for (j = 0; j < sk.length; j++) { keys.push({ index: sk[j], time: AEMCP.u.round(pr.keyTime(sk[j]), 4) }); }
                    } catch (e2) {}
                    o.numKeys = pr.numKeys;
                    o.selectedKeys = keys;
                    if (args.detail) { try { o.value = AEMCP.toJSONValue(pr.value); } catch (e3) {} }
                }
                out.selectedProperties.push(o);
            }
            if (sp.length > out.selectedProperties.length) { out.selectedPropertiesTruncated = sp.length; }
        }
        out.selectedItems = [];
        var sel = p.selection;
        for (i = 0; i < sel.length; i++) { out.selectedItems.push(itemBrief(sel[i])); }
        return out;
    }, { undo: false });

    // select_items lives in the project module (same behavior); not duplicated here.

    /* ------------------------------------------------------------------ caches */
    AEMCP.register("purge_caches", function (args) {
        var map = { all: "ALL_CACHES", image: "IMAGE_CACHES", snapshot: "SNAPSHOT_CACHES", undo: "UNDO_CACHES" };
        var t = String(args.target || "image").toLowerCase();
        if (!map[t]) { AEMCP.fail("Unknown target '" + args.target + "'. Valid: all, image, snapshot, undo."); }
        app.purge(PurgeTarget[map[t]]);
        return { purged: t, undoHistoryCleared: t === "all" || t === "undo" };
    }, { undo: false });

    /* ------------------------------------------------------------------ audits */
    function exprState(args, deadline) {
        return { maxDepth: args.maxDepth === undefined ? 12 : Number(args.maxDepth), deadline: deadline, stop: false,
            truncated: false, checked: 0, limited: false };
    }
    function scopeComps(args) {
        if (args.comp !== undefined && args.comp !== null && args.comp !== "") { return [AEMCP.getComp(args.comp)]; }
        return allComps();
    }

    AEMCP.register("find_expression_errors", function (args) {
        var comps = scopeComps(args), out = [], limit = args.limit === undefined ? 100 : Number(args.limit);
        var deadline = now() + 1000 * (args.maxSeconds === undefined ? 30 : Number(args.maxSeconds));
        var st = exprState(args, deadline), layersChecked = 0;
        for (var c = 0; c < comps.length && !st.truncated && !st.limited; c++) {
            for (var i = 1; i <= comps[c].numLayers; i++) {
                st.stop = false;
                layerExprErrors(comps[c], comps[c].layer(i), st, out, limit);
                layersChecked++;
                if (st.truncated || st.limited) { break; }
            }
        }
        return { errors: out, count: out.length, compsChecked: comps.length, layersChecked: layersChecked,
            expressionsChecked: st.checked, timedOut: st.truncated, limitReached: st.limited };
    }, { undo: false });

    AEMCP.register("project_health_report", function (args) {
        var p = AEMCP.proj(), quick = !!args.quick, i, j, it;
        var compLimit = args.compLimit === undefined ? 200 : Number(args.compLimit);
        var listLimit = args.listLimit === undefined ? 50 : Number(args.listLimit);
        var deadline = now() + 1000 * (args.maxSeconds === undefined ? 30 : Number(args.maxSeconds));
        var r = { project: { file: p.file ? p.file.fsName : null, numItems: p.numItems, dirty: p.dirty }, quick: quick,
            missingFootage: [], placeholders: [], unusedFootage: [], emptyFolders: [], emptyComps: [], duplicateSolids: [],
            layersOutsideCompTime: [], missingEffects: [], expressionErrors: [], missingFonts: [], counts: {}, notes: [] };
        function push(list, v) { if (list.length < listLimit) { list.push(v); return true; } return false; }
        var solids = {}, comps = [], nFootage = 0, nComps = 0, nFolders = 0, nSolids = 0;
        for (i = 1; i <= p.numItems; i++) {
            it = p.item(i);
            if (it instanceof FolderItem) {
                nFolders++;
                if (it.numItems === 0) { push(r.emptyFolders, itemBrief(it)); }
            } else if (it instanceof CompItem) {
                nComps++;
                comps.push(it);
                if (it.numLayers === 0) { push(r.emptyComps, itemBrief(it)); }
            } else if (it instanceof FootageItem) {
                var src = it.mainSource;
                if (src instanceof SolidSource) {
                    nSolids++;
                    // null-layer sources ("Null 1", "Null 2"...) are always separate; don't count them as duplicates
                    if (!/^Null( \d+)?$/.test(it.name)) {
                        var key = it.width + "x" + it.height + " " + AEMCP.hex(src.color);
                        if (!solids[key]) { solids[key] = []; }
                        solids[key].push(it);
                    }
                } else { nFootage++; }
                if (src instanceof PlaceholderSource) { push(r.placeholders, itemBrief(it)); }
                else if (it.footageMissing) {
                    var mf = itemBrief(it);
                    try { mf.file = it.file ? it.file.fsName : null; } catch (eF) {}
                    try { if (!mf.file && it.mainSource.missingFootagePath) { mf.file = it.mainSource.missingFootagePath; } } catch (eM) {}
                    push(r.missingFootage, mf);
                }
                if (it.usedIn.length === 0) { push(r.unusedFootage, itemBrief(it)); }
            }
        }
        for (var sk in solids) {
            if (solids.hasOwnProperty(sk) && solids[sk].length > 1) {
                push(r.duplicateSolids, { key: sk, count: solids[sk].length, names: AEMCP.u.map(solids[sk].slice(0, 10), function (x) { return x.name; }) });
            }
        }
        var fx = quick ? null : knownEffects(), st = exprState(args, deadline), missFx = {}, compsScanned = 0, layersScanned = 0;
        for (i = 0; i < comps.length && i < compLimit; i++) {
            var c = comps[i];
            compsScanned++;
            for (j = 1; j <= c.numLayers; j++) {
                var L = c.layer(j);
                layersScanned++;
                if (L.outPoint <= 0 || L.inPoint >= c.duration) {
                    push(r.layersOutsideCompTime, { comp: compBrief(c), layer: layerBrief(L), inPoint: AEMCP.u.round(L.inPoint, 4), outPoint: AEMCP.u.round(L.outPoint, 4), compDuration: AEMCP.u.round(c.duration, 4) });
                }
                if (quick) { continue; }
                try {
                    var parade = L.property("ADBE Effect Parade");
                    for (var e = 1; parade && e <= parade.numProperties; e++) {
                        var ef = parade.property(e);
                        if (!fx[ef.matchName]) {
                            push(r.missingEffects, { comp: compBrief(c), layer: layerBrief(L), effect: ef.name, matchName: ef.matchName });
                            missFx[ef.matchName] = true;
                        }
                    }
                } catch (eP) {}
                if (L instanceof TextLayer) {
                    try {
                        var td = L.property("ADBE Text Properties").property("ADBE Text Document").value;
                        var fo = null;
                        try { fo = td.fontObject; } catch (eO) {}
                        if (fo && fo.isSubstitute) { push(r.missingFonts, { comp: compBrief(c), layer: layerBrief(L), font: td.font, substitute: true }); }
                    } catch (eT) {}
                }
                if (!st.truncated && !st.limited) {
                    st.stop = false;
                    layerExprErrors(c, L, st, r.expressionErrors, listLimit);
                }
            }
            if (now() > deadline) { r.notes.push("Stopped after maxSeconds; later comps were not scanned."); break; }
        }
        if (!quick) {
            try {
                var mof = app.fonts.missingOrSubstitutedFonts;
                r.missingFontsInProject = AEMCP.u.map(mof, function (f) { return f.postScriptName || f.familyName; });
            } catch (eMF) { r.notes.push("Missing-font list needs AE 24+ (app.fonts)."); }
        } else {
            r.notes.push("quick mode: effects, fonts and expression errors were not checked.");
        }
        if (comps.length > compLimit) { r.notes.push("Only the first " + compLimit + " of " + comps.length + " comps were scanned (compLimit)."); }
        if (st.truncated) { r.notes.push("Expression scan hit the time limit (maxSeconds); results are partial."); }
        r.counts = { items: p.numItems, comps: nComps, footage: nFootage, solids: nSolids, folders: nFolders,
            compsScanned: compsScanned, layersScanned: layersScanned, expressionsChecked: st.checked,
            missingFootage: r.missingFootage.length, unusedFootage: r.unusedFootage.length, emptyFolders: r.emptyFolders.length,
            emptyComps: r.emptyComps.length, layersOutsideCompTime: r.layersOutsideCompTime.length,
            missingEffects: r.missingEffects.length, missingEffectTypes: AEMCP.u.keys(missFx), expressionErrors: r.expressionErrors.length,
            duplicateSolidGroups: r.duplicateSolids.length, missingFonts: r.missingFonts.length };
        var issues = r.missingFootage.length + r.missingEffects.length + r.expressionErrors.length + r.missingFonts.length;
        r.summary = issues ? issues + " blocking issue(s) (missing footage/effects/fonts or expression errors)." : "No blocking issues found.";
        r.listLimit = listLimit;
        return r;
    }, { undo: false });

    /* ------------------------------------------------------------------ search */
    AEMCP.register("search_layers", function (args) {
        var comps = scopeComps(args), out = [], limit = args.limit === undefined ? 200 : Number(args.limit);
        var nameM = makeMatcher(args.name, !!args.regex, !!args.caseSensitive);
        var types = toArray(args.type);
        var effM = (args.effect === undefined || args.effect === null || args.effect === "") ? null : String(args.effect);
        var deadline = now() + 1000 * (args.maxSeconds === undefined ? 30 : Number(args.maxSeconds)), timedOut = false;
        for (var c = 0; c < comps.length && out.length < limit; c++) {
            var comp = comps[c];
            for (var i = 1; i <= comp.numLayers && out.length < limit; i++) {
                if (now() > deadline) { timedOut = true; break; }
                var L = comp.layer(i), t = AEMCP.layerType(L);
                if (nameM && !nameM(L.name)) { continue; }
                if (types.length && AEMCP.u.indexOf(types, t) < 0) { continue; }
                if (args.label !== undefined && L.label !== Number(args.label)) { continue; }
                if (args.threeD !== undefined) { var is3 = false; try { is3 = !!L.threeDLayer; } catch (e3) {} if (is3 !== !!args.threeD) { continue; } }
                var hit = { comp: compBrief(comp), layer: layerBrief(L) };
                if (effM) {
                    var found = [], parade = null;
                    try { parade = L.property("ADBE Effect Parade"); } catch (eP) {}
                    for (var e = 1; parade && e <= parade.numProperties; e++) {
                        var ef = parade.property(e);
                        if (ef.matchName === effM || ef.name.toLowerCase().indexOf(effM.toLowerCase()) >= 0) { found.push(ef.name); }
                    }
                    if (!found.length) { continue; }
                    hit.effects = found;
                }
                if (args.hasExpression !== undefined) {
                    var st = { maxDepth: 12, stop: false, truncated: false }, has = false;
                    walkProps(L, 1, st, function (p) { if (hasExpr(p)) { has = true; return true; } return false; });
                    if (has !== !!args.hasExpression) { continue; }
                }
                out.push(hit);
            }
            if (timedOut) { break; }
        }
        return { matches: out, count: out.length, compsSearched: comps.length, limitReached: out.length >= limit, timedOut: timedOut };
    }, { undo: false });

    /* ------------------------------------------------------------------ batch rename */
    function changeCase(s, mode) {
        if (!mode) { return s; }
        mode = String(mode).toLowerCase();
        if (mode === "upper") { return s.toUpperCase(); }
        if (mode === "lower") { return s.toLowerCase(); }
        if (mode === "title") { return s.toLowerCase().replace(/(^|\s)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
        if (mode === "sentence") { var l = s.toLowerCase(); return l.charAt(0).toUpperCase() + l.substr(1); }
        AEMCP.fail("Unknown case '" + mode + "'. Valid: upper, lower, title, sentence.");
    }
    function renameSpec(args) {
        var hasAny = (args.find !== undefined && args.find !== "") || args.pattern || args.prefix || args.suffix || args["case"];
        if (!hasAny) { AEMCP.fail("Nothing to do: pass pattern, find (+replace), prefix, suffix and/or case."); }
        var re = null;
        if (args.find !== undefined && args.find !== null && args.find !== "") {
            var flags = "g" + (args.caseSensitive === false ? "i" : "");
            try { re = new RegExp(args.regex ? String(args.find) : escapeRe(args.find), flags); }
            catch (e) { AEMCP.fail("Invalid regular expression '" + args.find + "': " + e.message); }
        }
        return { re: re, args: args, start: args.start === undefined ? 1 : Number(args.start), step: args.step === undefined ? 1 : Number(args.step) };
    }
    function newName(orig, spec, k, ctx) {
        var a = spec.args, base = String(orig);
        if (spec.re) {
            var rep = a.replace === undefined || a.replace === null ? "" : String(a.replace);
            spec.re.lastIndex = 0;
            base = a.regex ? base.replace(spec.re, rep) : base.replace(spec.re, function () { return rep; });
        }
        var n = spec.start + k * spec.step, name = base;
        if (a.pattern) {
            name = String(a.pattern).replace(/\{(\w+)(?::(\d+))?\}/g, function (m, key, pad) {
                if (key === "n") {
                    var v = String(n);
                    if (pad) { while (v.length < Number(pad)) { v = "0" + v; } }
                    return v;
                }
                if (key === "name") { return base; }
                if (key === "orig") { return String(orig); }
                if (ctx[key] !== undefined && ctx[key] !== null) { return String(ctx[key]); }
                return m;
            });
        }
        if (a.prefix) { name = String(a.prefix) + name; }
        if (a.suffix) { name = name + String(a.suffix); }
        return changeCase(name, a["case"]);
    }

    AEMCP.register("batch_rename_layers", function (args) {
        var comp = AEMCP.getComp(args.comp), spec = renameSpec(args);
        var layers = AEMCP.getLayers(comp, args.layers === undefined ? "selected" : args.layers);
        var filt = makeMatcher(args.filter, false, false), changes = [], k = 0;
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            if (filt && !filt(L.name)) { continue; }
            var nn = newName(L.name, spec, k, { comp: comp.name, type: AEMCP.layerType(L), index: L.index, id: L.id });
            k++;
            if (nn === L.name) { continue; }
            changes.push({ index: L.index, from: L.name, to: nn, layer: L });
        }
        var applied = [];
        for (i = 0; i < changes.length; i++) {
            var ch = changes[i], o = { index: ch.index, from: ch.from, to: ch.to };
            if (!args.dryRun) {
                var wasLocked = ch.layer.locked;
                try {
                    if (wasLocked) { ch.layer.locked = false; }
                    ch.layer.name = ch.to;
                    if (wasLocked) { ch.layer.locked = true; }
                } catch (e) { o.error = e.toString(); }
            }
            applied.push(o);
        }
        return { comp: compBrief(comp), dryRun: !!args.dryRun, considered: k, renamed: args.dryRun ? 0 : applied.length, changes: applied };
    });

    function footageKind(it) {
        var s = it.mainSource;
        if (s instanceof SolidSource) { return "solid"; }
        if (s instanceof PlaceholderSource) { return "placeholder"; }
        try { if (s.isStill) { return "image"; } } catch (e) {}
        if (it.hasVideo) { return "video"; }
        if (it.hasAudio) { return "audio"; }
        return "other";
    }
    /** detailed kind used by filters/organize: composition, folder, solid, placeholder, image, video, audio, other */
    function itemKind(it) {
        if (it instanceof CompItem) { return "composition"; }
        if (it instanceof FolderItem) { return "folder"; }
        if (it instanceof FootageItem) { return footageKind(it); }
        return "other";
    }
    function inFolder(it, folder, recursive) {
        var f = it.parentFolder;
        if (!recursive) { return f === folder || (f && folder && f.id === folder.id); }
        while (f) {
            if (f.id === folder.id) { return true; }
            if (f === app.project.rootFolder) { break; }
            f = f.parentFolder;
        }
        return false;
    }
    function getFolder(ref) {
        if (ref === undefined || ref === null || ref === "" || ref === "root") { return app.project.rootFolder; }
        var f = AEMCP.getItem(ref, function (x) { return x instanceof FolderItem; });
        if (!(f instanceof FolderItem)) { AEMCP.fail("'" + ref + "' is not a folder."); }
        return f;
    }

    AEMCP.register("batch_rename_items", function (args) {
        var p = AEMCP.proj(), spec = renameSpec(args), list = [], i, it;
        var hasScope = args.items || args.folder || args.selected || args.type || args.filter;
        if (!hasScope) { AEMCP.fail("Pass a scope: items, folder, selected:true, type and/or filter (renaming the whole project needs an explicit filter, e.g. filter:'/.*/')."); }
        var types = toArray(args.type), filt = makeMatcher(args.filter, false, false), folder = null;
        if (args.folder) { folder = getFolder(args.folder); }
        if (args.items) {
            var refs = toArray(args.items);
            for (i = 0; i < refs.length; i++) { list.push(AEMCP.getItem(refs[i])); }
        } else {
            for (i = 1; i <= p.numItems; i++) { list.push(p.item(i)); }
        }
        var picked = AEMCP.u.filter(list, function (x) {
            if (args.selected && !x.selected) { return false; }
            if (folder && !inFolder(x, folder, args.recursive !== false)) { return false; }
            if (types.length && AEMCP.u.indexOf(types, itemKind(x)) < 0 && AEMCP.u.indexOf(types, AEMCP.itemType(x)) < 0) { return false; }
            if (filt && !filt(x.name)) { return false; }
            return true;
        });
        var changes = [];
        for (i = 0; i < picked.length; i++) {
            it = picked[i];
            var folderName = it.parentFolder && it.parentFolder !== p.rootFolder ? it.parentFolder.name : "";
            var nn = newName(it.name, spec, i, { type: itemKind(it), folder: folderName, id: it.id });
            if (nn === it.name) { continue; }
            var o = { id: it.id, from: it.name, to: nn };
            if (!args.dryRun) { try { it.name = nn; } catch (e) { o.error = e.toString(); } }
            changes.push(o);
        }
        return { dryRun: !!args.dryRun, considered: picked.length, renamed: args.dryRun ? 0 : changes.length, changes: changes };
    });

    /* ------------------------------------------------------------------ organize */
    var ORG_DEFAULTS = { comps: "Comps", precomps: "Precomps", images: "Footage/Images", video: "Footage/Video", audio: "Audio",
        solids: "Solids", placeholders: "Footage/Placeholders", other: "Footage/Other" };
    // (ExtendScript mis-parses chained ?: operators, so lookups use a map)
    var KIND_TO_CAT = { solid: "solids", placeholder: "placeholders", video: "video", audio: "audio", other: "other" };
    function findChildFolder(parent, name) {
        for (var i = 1; i <= parent.numItems; i++) {
            var c = parent.item(i);
            if (c instanceof FolderItem && c.name === name) { return c; }
        }
        return null;
    }

    AEMCP.register("organize_project", function (args) {
        var p = AEMCP.proj(), dry = !!args.dryRun, names = AEMCP.u.extend(AEMCP.u.extend({}, ORG_DEFAULTS), args.folders || {});
        var scope = getFolder(args.scopeFolder), parent = getFolder(args.parentFolder), recursive = !!args.recursive;
        var separatePre = !!args.separatePrecomps, i, it, created = [], moves = [], cache = {}, destIds = {}, skipped = 0;
        function ensure(path) {
            if (cache[path] !== undefined) { return cache[path]; }
            var segs = String(path).split("/"), cur = parent, fake = false, built = [];
            for (var s = 0; s < segs.length; s++) {
                var seg = AEMCP.u.trim(segs[s]);
                if (!seg) { continue; }
                built.push(seg);
                var next = fake ? null : findChildFolder(cur, seg);
                if (!next) {
                    if (dry) { fake = true; created.push(built.join("/")); continue; }
                    next = p.items.addFolder(seg);
                    next.parentFolder = cur;
                    created.push(built.join("/"));
                }
                cur = next;
            }
            cache[path] = fake ? null : cur;
            if (!fake) { destIds[cur.id] = true; }
            return cache[path];
        }
        var candidates = [];
        for (i = 1; i <= p.numItems; i++) {
            it = p.item(i);
            if (it instanceof FolderItem) { continue; }
            if (!inFolder(it, scope, recursive)) { continue; }
            candidates.push(it);
        }
        for (i = 0; i < candidates.length; i++) {
            it = candidates[i];
            var k = itemKind(it), cat;
            if (k === "composition") { cat = separatePre && it.usedIn.length > 0 ? "precomps" : "comps"; }
            else if (k === "image") { cat = "images"; }
            else { cat = KIND_TO_CAT[k] || "other"; }
            var dest = names[cat];
            if (!dest) { skipped++; continue; }
            var target = ensure(dest);
            if (target && it.parentFolder.id === target.id) { skipped++; continue; }
            var from = it.parentFolder === p.rootFolder ? "(root)" : AEMCP.itemPath(it.parentFolder);
            if (!dry) { it.parentFolder = target; }
            var to = dest;
            if (target) { to = AEMCP.itemPath(target); }
            else if (parent !== p.rootFolder) { to = AEMCP.itemPath(parent) + "/" + dest; }
            moves.push({ id: it.id, name: it.name, kind: k, from: from, to: to });
        }
        return { dryRun: dry, moved: dry ? 0 : moves.length, moves: moves, createdFolders: created, unchanged: skipped,
            scope: scope === p.rootFolder ? "(root)" : AEMCP.itemPath(scope), parentFolder: parent === p.rootFolder ? "(root)" : AEMCP.itemPath(parent) };
    });

    /* ------------------------------------------------------------------ Essential Graphics */
    function egInfo(comp) {
        var o = { comp: compBrief(comp), templateName: null, controllerCount: 0, controllers: [] };
        try { o.templateName = comp.motionGraphicsTemplateName || null; } catch (e) { o.note = "Essential Graphics scripting needs AE 15.1+."; return o; }
        try { o.controllerCount = comp.motionGraphicsTemplateControllerCount; } catch (e1) {}
        for (var i = 1; i <= o.controllerCount; i++) {
            try { o.controllers.push({ index: i, name: comp.getMotionGraphicsTemplateControllerName(i) }); } catch (e2) { o.controllers.push({ index: i, name: null }); }
        }
        return o;
    }

    AEMCP.register("list_essential_graphics", function (args) {
        return egInfo(AEMCP.getComp(args.comp));
    }, { undo: false });

    AEMCP.register("add_to_essential_graphics", function (args) {
        var comp = AEMCP.getComp(args.comp), entries = [], out = [], i;
        if (args.templateName) {
            try { comp.motionGraphicsTemplateName = String(args.templateName); }
            catch (eT) { AEMCP.fail("Setting the template name needs AE 15.1+: " + eT.toString()); }
        }
        if (args.properties) { entries = toArray(args.properties); }
        if (args.property !== undefined) { entries.push({ layer: args.layer, property: args.property, name: args.name }); }
        if (!entries.length && !args.templateName) { AEMCP.fail("Pass layer + property (and optional name), or a 'properties' list."); }
        for (i = 0; i < entries.length; i++) {
            var en = entries[i], L = AEMCP.getLayer(comp, en.layer), prop = AEMCP.getProp(L, en.property), ok = false, r;
            r = { layer: L.name, path: AEMCP.propPath(prop) };
            if (!AEMCP.isLeaf(prop)) { AEMCP.fail("'" + r.path + "' is a property group; pick a single property."); }
            var can = true;
            try { can = prop.canAddToMotionGraphicsTemplate(comp); } catch (eC) {}
            if (!can) { AEMCP.fail("'" + r.path + "' on layer '" + L.name + "' cannot be added to the Essential Graphics panel (unsupported property type)."); }
            if (en.name) {
                try { ok = prop.addToMotionGraphicsTemplateAs(comp, String(en.name)); r.method = "addToMotionGraphicsTemplateAs"; }
                catch (eA) { ok = prop.addToMotionGraphicsTemplate(comp); r.method = "addToMotionGraphicsTemplate"; r.note = "custom name needs AE 16.1+"; }
            } else {
                ok = prop.addToMotionGraphicsTemplate(comp);
                r.method = "addToMotionGraphicsTemplate";
            }
            r.added = !!ok;
            out.push(r);
        }
        var info = egInfo(comp);
        info.added = out;
        return info;
    });

    AEMCP.register("export_mogrt", function (args) {
        var comp = AEMCP.getComp(args.comp), p = AEMCP.proj();
        if (!args.folder) { AEMCP.fail("'folder' is required (absolute output folder; the file is named <templateName>.mogrt)."); }
        // exportAsMotionGraphicsTemplate shows a modal Save As dialog when the project has no file (verified in AE 26.5),
        // so refuse instead of freezing After Effects.
        if (!p.file) { AEMCP.fail("The project must be saved to a file first (AE would open a Save As dialog). Save it with the project tools, then retry."); }
        if (p.dirty) {
            if (!args.saveProject) { AEMCP.fail("The project has unsaved changes and AE may prompt to save. Pass saveProject:true to save it to " + p.file.fsName + " first."); }
            p.save();
        }
        if (args.templateName) { comp.motionGraphicsTemplateName = String(args.templateName); }
        var tname = comp.motionGraphicsTemplateName;
        if (!tname || tname === "Untitled") { tname = comp.name; comp.motionGraphicsTemplateName = tname; }
        var dir = new Folder(String(args.folder));
        if (!dir.exists) { dir.create(); }
        var f = new File(dir.fsName + "/" + tname + ".mogrt");
        if (f.exists && !args.overwrite) { AEMCP.fail("File exists: " + f.fsName + ". Pass overwrite:true to replace it."); }
        var ok = comp.exportAsMotionGraphicsTemplate(!!args.overwrite, dir.fsName);
        var g = new File(f.fsName);
        return { exported: !!ok && g.exists, path: g.fsName, bytes: g.exists ? g.length : 0, templateName: tname,
            controllerCount: comp.motionGraphicsTemplateControllerCount };
    });

    /* ------------------------------------------------------------------ control layer */
    var CONTROL_TYPES = {
        slider: { m: "ADBE Slider Control", dims: 1 }, angle: { m: "ADBE Angle Control", dims: 1 },
        checkbox: { m: "ADBE Checkbox Control", dims: 1 }, color: { m: "ADBE Color Control", dims: 4 },
        point: { m: "ADBE Point Control", dims: 2 }, point3d: { m: "ADBE Point3D Control", dims: 3 },
        layer: { m: "ADBE Layer Control", dims: 0 }, dropdown: { m: "ADBE Dropdown Control", dims: 1 }
    };
    function controlTypeOf(fx) {
        for (var k in CONTROL_TYPES) { if (CONTROL_TYPES.hasOwnProperty(k) && CONTROL_TYPES[k].m === fx.matchName) { return k; } }
        return null;
    }
    function findEffectByName(parade, name) {
        for (var i = 1; i <= parade.numProperties; i++) { if (parade.property(i).name === name) { return parade.property(i); } }
        return null;
    }
    function linkExpression(ctrlRef, ctrlDims, prop, mode, custom) {
        if (custom) { return String(custom).split("{ctrl}").join(ctrlRef); }
        var v = prop.value, n = AEMCP.u.isArray(v) ? v.length : 1, els = [], i;
        mode = String(mode || "replace").toLowerCase();
        if (AEMCP.u.indexOf(["replace", "add", "multiply", "toggle"], mode) < 0) { AEMCP.fail("Unknown link mode '" + mode + "'. Valid: replace, add, multiply, toggle."); }
        if (ctrlDims === 0) { AEMCP.fail("Layer controls cannot be linked automatically; pass a custom 'expression' using {ctrl}."); }
        for (i = 0; i < n; i++) {
            var val = n === 1 ? "value" : "value[" + i + "]";
            var ci = null;
            if (ctrlDims === 1) { ci = "c"; } else if (i < ctrlDims) { ci = "c[" + i + "]"; }
            var e;
            if (mode === "toggle") { e = "(c ? " + val + " : 0)"; }
            else if (ci === null) { e = val; }
            else if (mode === "replace") { e = ci; }
            else if (mode === "add") { e = val + " + " + ci; }
            else { e = val + " * " + ci; }
            els.push(e);
        }
        return "var c = " + ctrlRef + ";\n" + (n === 1 ? els[0] : "[" + els.join(", ") + "]");
    }

    AEMCP.register("create_control_layer", function (args) {
        var comp = AEMCP.getComp(args.comp), name = args.name ? String(args.name) : "Controls", L = null, reused = false, i;
        if (args.reuse !== false) {
            for (i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).name === name) { L = comp.layer(i); reused = true; break; } }
        }
        if (!L) {
            L = comp.layers.addNull(comp.duration);
            L.name = name;
            L.startTime = 0;
            try { L.inPoint = 0; L.outPoint = comp.duration; } catch (eD) {}
            if (args.label !== undefined) { L.label = Number(args.label); }
        }
        var lid = L.id, controls = toArray(args.controls), made = [];
        function layerNow() { for (var q = 1; q <= comp.numLayers; q++) { if (comp.layer(q).id === lid) { return comp.layer(q); } } return L; }
        for (i = 0; i < controls.length; i++) {
            var c = controls[i], t = String(c.type || "slider").toLowerCase(), def = CONTROL_TYPES[t];
            if (!def) { AEMCP.fail("Unknown control type '" + c.type + "'. Valid: " + AEMCP.u.keys(CONTROL_TYPES).join(", ")); }
            if (!c.name) { AEMCP.fail("Each control needs a 'name'."); }
            var parade = layerNow().property("ADBE Effect Parade");
            var fx = findEffectByName(parade, String(c.name)), existed = !!fx, idx;
            if (fx && fx.matchName !== def.m) { AEMCP.fail("Layer '" + name + "' already has an effect named '" + c.name + "' of another type (" + fx.matchName + ")."); }
            if (!fx) {
                fx = parade.addProperty(def.m);
                idx = fx.propertyIndex;
                parade = layerNow().property("ADBE Effect Parade");
                parade.property(idx).name = String(c.name);
            } else { idx = fx.propertyIndex; }
            var prop = layerNow().property("ADBE Effect Parade").property(idx).property(1);
            if (t === "dropdown" && c.items) {
                try { prop = prop.setPropertyParameters(toArray(c.items)); }
                catch (eDD) { AEMCP.fail("Setting dropdown items needs AE 17.0.1+: " + eDD.toString()); }
                prop = layerNow().property("ADBE Effect Parade").property(idx).property(1);
            }
            if (c.value !== undefined && c.value !== null) {
                var v = c.value;
                if (t === "layer") { v = AEMCP.getLayer(comp, v).index; }
                else if (t === "checkbox" && typeof v === "boolean") { v = v ? 1 : 0; }
                else { v = AEMCP.fromJSONValue(prop, v); }
                prop.setValue(v);
            }
            made.push({ name: String(c.name), type: t, matchName: def.m, effectIndex: idx, existed: existed, value: AEMCP.toJSONValue(prop.value) });
        }
        var links = toArray(args.links), linked = [];
        var Lnow = layerNow();
        for (i = 0; i < links.length; i++) {
            var lk = links[i];
            if (!lk.control) { AEMCP.fail("Each link needs 'control' (control name), 'layer' and 'property'."); }
            var cfx = findEffectByName(Lnow.property("ADBE Effect Parade"), String(lk.control));
            if (!cfx) { AEMCP.fail("No control named '" + lk.control + "' on layer '" + name + "'."); }
            var ct = controlTypeOf(cfx);
            var tl = AEMCP.getLayer(comp, lk.layer), tp = AEMCP.getProp(tl, lk.property);
            if (!AEMCP.isLeaf(tp) || !tp.canSetExpression) { AEMCP.fail("'" + AEMCP.propPath(tp) + "' on '" + tl.name + "' cannot take an expression."); }
            var ref = "thisComp.layer(\"" + escJs(Lnow.name) + "\").effect(\"" + escJs(cfx.name) + "\")(1)";
            var expr = linkExpression(ref, ct ? CONTROL_TYPES[ct].dims : 1, tp, lk.mode, lk.expression);
            tp.expression = expr;
            var lr = { layer: tl.name, property: AEMCP.propPath(tp), control: cfx.name, expression: expr };
            try { var vv = tp.value; vv = null; if (tp.expressionError) { lr.error = tp.expressionError; } } catch (eX) { lr.error = eX.toString(); }
            linked.push(lr);
        }
        return { layer: layerBrief(Lnow), comp: compBrief(comp), reused: reused, controls: made, links: linked };
    });
}());
