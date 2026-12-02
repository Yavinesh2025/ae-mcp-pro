/* system: bridge health, app info, raw script execution, batching */

AEMCP.register("ping", function () {
    return { pong: true, libVersion: AEMCP.version, aeVersion: app.version, buildName: app.buildName,
        projectOpen: !!app.project, projectFile: app.project && app.project.file ? app.project.file.fsName : null };
}, { undo: false });

AEMCP.register("get_app_info", function () {
    var o = { version: app.version, buildName: app.buildName, buildNumber: app.buildNumber, language: String(app.isoLanguage),
        os: $.os, libVersion: AEMCP.version, memoryInUse: app.memoryInUse, isRenderEngine: app.isRenderEngine,
        isWatchFolder: app.isWatchFolder, effectsCount: app.effects.length, project: null };
    try { o.disableRendering = app.disableRendering; } catch (e) {}
    try { o.fontsAvailable = app.fonts ? app.fonts.allFonts.length : null; } catch (e2) {}
    if (app.project) {
        var p = app.project;
        o.project = { name: p.file ? p.file.name : "Untitled", file: p.file ? p.file.fsName : null, numItems: p.numItems,
            dirty: p.dirty, bitsPerChannel: p.bitsPerChannel, linearBlending: p.linearBlending,
            activeItem: p.activeItem ? { id: p.activeItem.id, name: p.activeItem.name } : null,
            renderQueueItems: p.renderQueue.numItems };
        try { o.project.workingSpace = p.workingSpace; } catch (e3) {}
        try { o.project.expressionEngine = p.expressionEngine; } catch (e4) {}
    }
    return o;
}, { undo: false });

/** Run arbitrary ExtendScript. The code's last expression value (or `return` inside a function body) is returned. */
AEMCP.register("run_script", function (args) {
    if (!args.code) { AEMCP.fail("'code' is required."); }
    var r;
    if (args.wrapInFunction) {
        r = (new Function("args", "AEMCP", args.code))(args.args || {}, AEMCP);
    } else {
        r = eval(args.code);
    }
    return AEMCP.toJSONValueDeep(r);
}, { undo: true });

AEMCP.register("run_script_file", function (args) {
    var f = new File(args.path);
    if (!f.exists) { AEMCP.fail("Script file not found: " + args.path); }
    var r = $.evalFile(f);
    return AEMCP.toJSONValueDeep(r);
});

/** Run many commands in one round trip and ONE undo step. stopOnError default true. */
AEMCP.register("batch", function (args) {
    var cmds = args.commands || [], out = [], stop = args.stopOnError !== false;
    for (var i = 0; i < cmds.length; i++) {
        var c = cmds[i];
        try {
            if (c.command === "batch") { AEMCP.fail("Nested batch is not allowed."); }
            out.push({ index: i, command: c.command, ok: true, result: AEMCP.call(c.command, c.args || {}) });
        } catch (e) {
            out.push({ index: i, command: c.command, ok: false, error: e.aemcp ? e.message : e.toString() + (e.line ? " (line " + e.line + ")" : "") });
            if (stop) { break; }
        }
    }
    var failed = AEMCP.u.filter(out, function (r) { return !r.ok; }).length;
    return { total: cmds.length, executed: out.length, failed: failed, results: out };
});

AEMCP.register("list_commands", function () {
    var k = AEMCP.u.keys(AEMCP.handlers);
    k.sort();
    return { count: k.length, commands: k };
}, { undo: false });

function isA(v, className) {
    var C = $.global[className];
    if (typeof C !== "function") { return false; }
    try { return v instanceof C; } catch (e) { return false; }
}

/** Like toJSONValue, but also walks plain objects/arrays and summarizes AE objects. */
AEMCP.toJSONValueDeep = function (v, depth) {
    depth = depth || 0;
    if (depth > 8) { return "[max depth]"; }
    if (v === null || v === undefined) { return null; }
    var t = typeof v;
    if (t === "number" || t === "string" || t === "boolean") { return v; }
    if (t === "function") { return "[function]"; }
    // Not every AE base class is exposed as a global (e.g. `Item` is undefined), so test by name, guarded.
    if (isA(v, "CompItem")) { return AEMCP.describeComp(v); }
    if (isA(v, "AVItem") || isA(v, "FolderItem")) { return AEMCP.describeItem(v); }
    if (isA(v, "AVLayer") || isA(v, "TextLayer") || isA(v, "ShapeLayer") || isA(v, "CameraLayer") || isA(v, "LightLayer") || isA(v, "Layer")) { return AEMCP.describeLayer(v); }
    if (isA(v, "Property") || isA(v, "PropertyGroup") || isA(v, "MaskPropertyGroup")) { return AEMCP.describeProp(v); }
    if (isA(v, "TextDocument") || isA(v, "Shape") || isA(v, "MarkerValue")) { return AEMCP.toJSONValue(v); }
    if (isA(v, "File") || isA(v, "Folder")) { return v.fsName; }
    if (AEMCP.u.isArray(v)) { return AEMCP.u.map(v, function (x) { return AEMCP.toJSONValueDeep(x, depth + 1); }); }
    if (t === "object") {
        var o = {};
        for (var k in v) { if (v.hasOwnProperty(k)) { o[k] = AEMCP.toJSONValueDeep(v[k], depth + 1); } }
        return o;
    }
    return String(v);
};
