/*  AE MCP Pro Bridge panel.
    Install into "Scripts/ScriptUI Panels", then open Window > AE-MCP-Pro-Bridge.jsx (or File > Scripts > Run Script File).
    It polls <userData>/ae-mcp-pro/bridge/queue for request files written by the MCP server, runs them with
    AEMCP.dispatch, and writes <bridge>/results/<id>.json. A heartbeat file tells the server the panel is alive.
    The AEMCP library is inlined above this code by tools/build-jsx.mjs.
*/
(function (thisObj) {
    var G = $.global;
    var dir = AEMCP.bridgeDir();
    var qDir = new Folder(dir + "/queue"), rDir = new Folder(dir + "/results");
    if (!qDir.exists) { qDir.create(); }
    if (!rDir.exists) { rDir.create(); }

    // Cancel a poller left by a previous run of this panel (re-opening the panel re-runs this file).
    try { if (G.AEMCP_taskId) { app.cancelTask(G.AEMCP_taskId); } } catch (e0) {}

    G.AEMCP_state = { running: true, count: 0, errors: 0, lastBeat: 0, log: [], ui: null };
    var S = G.AEMCP_state;

    function log(msg) {
        var d = new Date();
        var line = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + ":" + ("0" + d.getSeconds()).slice(-2) + "  " + msg;
        S.log.unshift(line);
        if (S.log.length > 60) { S.log.length = 60; }
        try {
            if (S.ui && S.ui.list) {
                S.ui.list.removeAll();
                for (var i = 0; i < Math.min(S.log.length, 25); i++) { S.ui.list.add("item", S.log[i]); }
            }
        } catch (e) {}
    }
    function status() {
        try {
            if (S.ui && S.ui.status) {
                S.ui.status.text = (S.running ? "\u25cf Listening" : "\u25cb Paused") + "   handled: " + S.count + "   errors: " + S.errors;
            }
        } catch (e) {}
    }
    function heartbeat() {
        var now = new Date().getTime();
        if (now - S.lastBeat < 1000) { return; }
        S.lastBeat = now;
        try {
            AEMCP.writeAtomic(dir + "/heartbeat.json", AEMCP.json.stringify({ time: now, pid: $.pid || null,
                aeVersion: app.version, libVersion: AEMCP.version, running: S.running,
                project: app.project && app.project.file ? app.project.file.fsName : null }));
        } catch (e) {}
    }

    G.AEMCP_poll = function () {
        heartbeat();
        if (!S.running) { return; }
        var files = qDir.getFiles("*.json");
        if (!files.length) { return; }
        files.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
        for (var i = 0; i < files.length; i++) {
            var f = files[i], text;
            try {
                f.encoding = "UTF-8";
                if (!f.open("r")) { continue; }
                text = f.read();
                f.close();
                f.remove();
            } catch (eR) { continue; }
            var id = f.name.replace(/\.json$/, "");
            // Hot-reload: the server sends its library path + stamp; reload when they differ from what is loaded,
            // so an old installed panel always runs the server's current tool handlers.
            try {
                var ls = text.match(/"libStamp":"([^"]*)"/), lp = text.match(/"libPath":"([^"]*)"/);
                if (ls && lp && $.global.AEMCP.libStamp !== ls[1] && (new File(lp[1])).exists) {
                    $.evalFile(new File(lp[1]));
                    $.global.AEMCP.libStamp = ls[1];
                    log("library reloaded (v" + $.global.AEMCP.version + ")");
                }
            } catch (eLib) { log("library reload failed: " + eLib.toString()); }
            var out = $.global.AEMCP.dispatch(text);
            var ok = out.indexOf("\"ok\":true") >= 0;
            S.count++;
            if (!ok) { S.errors++; }
            try {
                var cmd = (text.match(/"command"\s*:\s*"([^"]+)"/) || [0, "?"])[1];
                log((ok ? "ok   " : "ERR  ") + cmd);
            } catch (eL) {}
            try { AEMCP.writeAtomic(rDir.fsName + "/" + id + ".json", out); } catch (eW) { log("write failed: " + eW.toString()); }
            status();
        }
    };

    // ---------- UI
    var win = (thisObj instanceof Panel) ? thisObj : new Window("palette", "AE MCP Pro Bridge", undefined, { resizeable: true });
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 6;
    win.margins = 8;
    // Brand header: big "YAVINESH" in the accent color, product name underneath.
    var brand = win.add("statictext", undefined, "YAVINESH");
    try {
      brand.graphics.font = ScriptUI.newFont(brand.graphics.font.name, "BOLD", 22);
      brand.graphics.foregroundColor = brand.graphics.newPen(brand.graphics.PenType.SOLID_COLOR, [0.0, 0.78, 1.0, 1], 1);
    } catch (eB) {}
    var head = win.add("group");
    head.orientation = "row";
    head.alignChildren = ["left", "center"];
    var title = head.add("statictext", undefined, "AE MCP Pro  v" + AEMCP.version + "  by Yavinesh");
    try { title.graphics.font = ScriptUI.newFont(title.graphics.font.name, "BOLD", title.graphics.font.size); } catch (eF) {}
    var stat = win.add("statictext", undefined, "", { truncate: "end" });
    stat.preferredSize = [260, 18];
    var btns = win.add("group");
    btns.orientation = "row";
    var toggle = btns.add("button", undefined, "Pause");
    var clear = btns.add("button", undefined, "Clear log");
    var list = win.add("listbox", undefined, [], { multiselect: false });
    list.preferredSize = [260, 160];
    var foot = win.add("statictext", undefined, "Bridge: " + dir, { truncate: "middle" });
    foot.preferredSize = [260, 18];
    S.ui = { status: stat, list: list };

    toggle.onClick = function () {
        S.running = !S.running;
        toggle.text = S.running ? "Pause" : "Resume";
        log(S.running ? "resumed" : "paused");
        status();
    };
    clear.onClick = function () { S.log = []; list.removeAll(); };
    win.onResizing = win.onResize = function () { this.layout.resize(); };

    G.AEMCP_taskId = app.scheduleTask("AEMCP_poll()", 80, true);
    log("listening (lib " + AEMCP.version + ", AE " + app.version + ")");
    status();
    heartbeat();

    if (win instanceof Window) { win.center(); win.show(); } else { win.layout.layout(true); }
}(this));
