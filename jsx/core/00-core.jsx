/*  AE MCP Pro - core runtime (ExtendScript / ES3).
    Loaded once into After Effects' main script engine (by the bridge panel, or per call in direct mode).
    Every tool module registers handlers with AEMCP.register(name, fn, opts).

    ES3 RULES (enforced by tools/check-jsx.mjs):
      - no let/const/arrow functions/template strings/trailing commas/reserved-word property names
      - no Array.prototype.forEach/map/filter/indexOf/some/every/reduce, Object.keys, String.trim, JSON.*
        -> use AEMCP.u.each/map/filter/indexOf/keys/trim and AEMCP.json.stringify/parse
*/
$.global.AEMCP = { version: "1.0.0", handlers: {}, meta: {} };
var AEMCP = $.global.AEMCP;

/* ------------------------------------------------------------------ utils */
AEMCP.u = {
    isArray: function (v) { return Object.prototype.toString.call(v) === "[object Array]"; },
    each: function (arr, fn) { for (var i = 0; i < arr.length; i++) { fn(arr[i], i); } },
    map: function (arr, fn) { var out = []; for (var i = 0; i < arr.length; i++) { out.push(fn(arr[i], i)); } return out; },
    filter: function (arr, fn) { var out = []; for (var i = 0; i < arr.length; i++) { if (fn(arr[i], i)) { out.push(arr[i]); } } return out; },
    indexOf: function (arr, v) { for (var i = 0; i < arr.length; i++) { if (arr[i] === v) { return i; } } return -1; },
    keys: function (o) { var k = []; for (var p in o) { if (o.hasOwnProperty(p)) { k.push(p); } } return k; },
    trim: function (s) { return String(s).replace(/^\s+|\s+$/g, ""); },
    has: function (o, k) { return o !== null && o !== undefined && o[k] !== undefined && o[k] !== null; },
    extend: function (a, b) { for (var p in b) { if (b.hasOwnProperty(p)) { a[p] = b[p]; } } return a; },
    norm: function (s) { return String(s).toLowerCase().replace(/[\s_\-]+/g, ""); },
    round: function (n, d) { var m = Math.pow(10, d === undefined ? 4 : d); return Math.round(n * m) / m; }
};

/* ------------------------------------------------------------------ JSON */
AEMCP.json = (function () {
    var esc = /[\\\"\u0000-\u001f\u007f-\u009f\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
    var meta = { "\b": "\\b", "\t": "\\t", "\n": "\\n", "\f": "\\f", "\r": "\\r", "\"": "\\\"", "\\": "\\\\" };
    function quote(s) {
        esc.lastIndex = 0;
        return "\"" + (esc.test(s) ? s.replace(esc, function (a) {
            var c = meta[a];
            return typeof c === "string" ? c : "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4);
        }) : s) + "\"";
    }
    function str(v, depth) {
        if (depth > 64) { return "\"[max depth]\""; }
        if (v === null || v === undefined) { return "null"; }
        var t = typeof v;
        if (t === "number") { return isFinite(v) ? String(v) : "null"; }
        if (t === "boolean") { return String(v); }
        if (t === "string") { return quote(v); }
        if (t === "function") { return "null"; }
        if (v instanceof Date) { return quote(v.toUTCString()); }
        var parts = [], i;
        if (AEMCP.u.isArray(v)) {
            for (i = 0; i < v.length; i++) { parts.push(str(v[i], depth + 1)); }
            return "[" + parts.join(",") + "]";
        }
        if (v instanceof File || v instanceof Folder) { return quote(v.fsName); }
        for (var k in v) {
            if (!v.hasOwnProperty(k)) { continue; }
            var val = v[k];
            if (val === undefined || typeof val === "function") { continue; }
            parts.push(quote(k) + ":" + str(val, depth + 1));
        }
        return "{" + parts.join(",") + "}";
    }
    function parse(text) {
        var cx = /[\u0000\u00ad\u0600-\u0604\u070f\u17b4\u17b5\u200c-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff0-\uffff]/g;
        text = String(text);
        cx.lastIndex = 0;
        if (cx.test(text)) {
            text = text.replace(cx, function (a) { return "\\u" + ("0000" + a.charCodeAt(0).toString(16)).slice(-4); });
        }
        if (/^[\],:{}\s]*$/.test(text.replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
                .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?/g, "]")
                .replace(/(?:^|:|,)(?:\s*\[)+/g, ""))) {
            return eval("(" + text + ")");
        }
        throw new Error("AEMCP.json.parse: invalid JSON");
    }
    return { stringify: function (v) { return str(v, 0); }, parse: parse };
}());

/* ------------------------------------------------------------------ registry & errors */
/** Register a tool handler. opts: { undo: true|false (default true) } */
AEMCP.register = function (name, fn, opts) {
    AEMCP.handlers[name] = fn;
    AEMCP.meta[name] = opts || {};
};
/** Throw a user-facing error (message is returned to the AI verbatim). */
AEMCP.fail = function (msg) {
    var e = new Error(msg);
    e.aemcp = true;
    throw e;
};

/* ------------------------------------------------------------------ project / items */
AEMCP.proj = function () {
    if (!app.project) { app.newProject(); }
    return app.project;
};
AEMCP.itemType = function (item) {
    if (item instanceof CompItem) { return "composition"; }
    if (item instanceof FolderItem) { return "folder"; }
    if (item instanceof FootageItem) {
        var s = item.mainSource;
        if (s instanceof SolidSource) { return "solid"; }
        if (s instanceof PlaceholderSource) { return "placeholder"; }
        return "footage";
    }
    return "unknown";
};
/** Path of an item inside the project panel, e.g. "Assets/Images/logo.png" */
AEMCP.itemPath = function (item) {
    var parts = [item.name], f = item.parentFolder;
    while (f && f !== app.project.rootFolder) { parts.unshift(f.name); f = f.parentFolder; }
    return parts.join("/");
};
/** Resolve a project item. ref: number = item id; string = name or "Folder/Sub/Name" path; {id}|{name}|{index}. */
AEMCP.getItem = function (ref, typeFilter) {
    var p = AEMCP.proj(), i, it;
    if (ref === undefined || ref === null || ref === "" || ref === "active") {
        if (p.activeItem) { return p.activeItem; }
        AEMCP.fail("No item reference given and no item is active.");
    }
    if (typeof ref === "object") {
        if (ref.id !== undefined) { ref = Number(ref.id); }
        else if (ref.index !== undefined) { return p.item(Number(ref.index)); }
        else if (ref.name !== undefined) { ref = String(ref.name); }
    }
    if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
        // itemByID throws "internal verification failure {Item Not Found}" for ids of deleted items
        try { it = p.itemByID(Number(ref)); } catch (eId) { it = null; }
        if (it) { return it; }
        if (typeof ref === "number") { AEMCP.fail("No project item with id " + ref + "."); }
    }
    var s = String(ref), matches = [];
    for (i = 1; i <= p.numItems; i++) {
        it = p.item(i);
        if (typeFilter && !typeFilter(it)) { continue; }
        if (it.name === s || (s.indexOf("/") > 0 && AEMCP.itemPath(it) === s)) { matches.push(it); }
    }
    if (!matches.length) {
        for (i = 1; i <= p.numItems; i++) {
            it = p.item(i);
            if (typeFilter && !typeFilter(it)) { continue; }
            if (it.name.toLowerCase() === s.toLowerCase()) { matches.push(it); }
        }
    }
    if (!matches.length) { AEMCP.fail("No project item named '" + s + "'."); }
    return matches[0];
};
/** Resolve a composition. ref omitted/"active" -> active comp (or the comp open in the viewer). */
AEMCP.getComp = function (ref) {
    var p = AEMCP.proj();
    if (ref === undefined || ref === null || ref === "" || ref === "active") {
        if (p.activeItem instanceof CompItem) { return p.activeItem; }
        try {
            if (app.activeViewer && app.activeViewer.type === ViewerType.VIEWER_COMPOSITION) {
                app.activeViewer.setActive();
                if (p.activeItem instanceof CompItem) { return p.activeItem; }
            }
        } catch (e) {}
        AEMCP.fail("No active composition. Pass 'comp' (name or id) or open a comp in the viewer.");
    }
    var it = AEMCP.getItem(ref, function (x) { return x instanceof CompItem; });
    if (!(it instanceof CompItem)) { AEMCP.fail("Item '" + ref + "' is not a composition."); }
    return it;
};

/* ------------------------------------------------------------------ layers */
/** Resolve a layer. ref: number = 1-based index; string = name; {id}|{index}|{name}; "selected" = first selected. */
AEMCP.getLayer = function (comp, ref) {
    if (ref === undefined || ref === null || ref === "" || ref === "selected") {
        if (comp.selectedLayers.length) { return comp.selectedLayers[0]; }
        AEMCP.fail("No layer given and no layer is selected in '" + comp.name + "'.");
    }
    var L = null, i;
    if (typeof ref === "object") {
        if (ref.id !== undefined) {
            for (i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).id === Number(ref.id)) { return comp.layer(i); } }
            AEMCP.fail("No layer with id " + ref.id + " in '" + comp.name + "'.");
        }
        if (ref.index !== undefined) { ref = Number(ref.index); }
        else if (ref.name !== undefined) { ref = String(ref.name); }
    }
    if (typeof ref === "number") {
        if (ref < 1 || ref > comp.numLayers) { AEMCP.fail("Layer index " + ref + " is out of range (comp '" + comp.name + "' has " + comp.numLayers + " layers)."); }
        return comp.layer(ref);
    }
    try { L = comp.layer(String(ref)); } catch (e1) { L = null; }
    if (L) { return L; }
    for (i = 1; i <= comp.numLayers; i++) {
        if (comp.layer(i).name.toLowerCase() === String(ref).toLowerCase()) { return comp.layer(i); }
    }
    AEMCP.fail("No layer named '" + ref + "' in comp '" + comp.name + "'.");
};
/** Resolve many layers. refs: array of refs | "selected" | "all" | single ref. */
AEMCP.getLayers = function (comp, refs) {
    var out = [], i;
    if (refs === "all") { for (i = 1; i <= comp.numLayers; i++) { out.push(comp.layer(i)); } return out; }
    if (refs === undefined || refs === null || refs === "selected") {
        for (i = 0; i < comp.selectedLayers.length; i++) { out.push(comp.selectedLayers[i]); }
        if (!out.length) { AEMCP.fail("No layers given and none selected in '" + comp.name + "'."); }
        return out;
    }
    if (!AEMCP.u.isArray(refs)) { refs = [refs]; }
    for (i = 0; i < refs.length; i++) { out.push(AEMCP.getLayer(comp, refs[i])); }
    return out;
};
AEMCP.layerType = function (L) {
    if (L instanceof CameraLayer) { return "camera"; }
    if (L instanceof LightLayer) { return "light"; }
    if (L instanceof TextLayer) { return "text"; }
    if (L instanceof ShapeLayer) { return "shape"; }
    if (L instanceof AVLayer) {
        if (L.nullLayer) { return "null"; }
        if (L.adjustmentLayer) { return "adjustment"; }
        var s = L.source;
        if (s instanceof CompItem) { return "precomp"; }
        if (s && s.mainSource instanceof SolidSource) { return "solid"; }
        if (s && !s.hasVideo && s.hasAudio) { return "audio"; }
        if (s && s.mainSource && s.mainSource.isStill) { return "still"; }
        return "footage";
    }
    return "layer";
};

/* ------------------------------------------------------------------ enums */
/** Reverse lookup of an AE enum value -> its name, e.g. AEMCP.enumName(BlendingMode, L.blendingMode) -> "SCREEN" */
AEMCP.enumName = function (enumObj, value) {
    try { for (var k in enumObj) { if (enumObj[k] === value) { return k; } } } catch (e) {}
    return String(value);
};
/** Name -> AE enum value. Accepts "SCREEN", "screen", "Color Dodge", "color-dodge". Fails with the valid list. */
AEMCP.enumValue = function (enumObj, name, label) {
    if (typeof name === "number") { return name; }
    var want = String(name).toUpperCase().replace(/[\s\-]+/g, "_"), k, valid = [];
    if (enumObj[want] !== undefined) { return enumObj[want]; }
    var flat = want.replace(/_/g, "");
    for (k in enumObj) {
        if (typeof enumObj[k] !== "number") { continue; }
        valid.push(k);
        if (k.replace(/_/g, "") === flat) { return enumObj[k]; }
    }
    AEMCP.fail("Unknown " + (label || "enum") + " '" + name + "'. Valid: " + valid.join(", "));
};

/* ------------------------------------------------------------------ time & colors */
/** seconds (number) | "12f" frames | "HH:MM:SS:FF" timecode | "1.5s" -> seconds */
AEMCP.time = function (comp, v) {
    if (v === undefined || v === null) { return comp ? comp.time : 0; }
    if (typeof v === "number") { return v; }
    var s = String(v), fps = comp ? comp.frameRate : 30, m;
    if ((m = s.match(/^(-?\d+(?:\.\d+)?)f$/))) { return Number(m[1]) / fps; }
    if ((m = s.match(/^(-?\d+(?:\.\d+)?)s$/))) { return Number(m[1]); }
    if (s.indexOf(":") >= 0) {
        var p = s.split(/[:;]/), secs = 0, mult = [3600, 60, 1];
        var ff = p.length === 4 ? Number(p.pop()) : 0;
        var off = 3 - p.length;
        for (var i = 0; i < p.length; i++) { secs += Number(p[i]) * mult[i + off]; }
        return secs + ff / fps;
    }
    return Number(s);
};
/** "#ff8800" | "ff8800" | [r,g,b(,a)] in 0..1 or 0..255 -> [r,g,b] (or [r,g,b,a] when withAlpha) in 0..1 */
AEMCP.color = function (v, withAlpha) {
    var c;
    if (typeof v === "string") {
        var h = v.replace(/^#/, "");
        if (h.length === 3) { h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2); }
        if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(h)) { AEMCP.fail("Bad color '" + v + "'. Use #RRGGBB or [r,g,b]."); }
        c = [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
        if (h.length === 8) { c.push(parseInt(h.substr(6, 2), 16) / 255); }
    } else if (AEMCP.u.isArray(v)) {
        c = v.slice(0);
        var big = false;
        for (var i = 0; i < c.length; i++) { if (c[i] > 1) { big = true; } }
        if (big) { for (i = 0; i < c.length; i++) { c[i] = c[i] / 255; } }
    } else {
        AEMCP.fail("Bad color value. Use #RRGGBB or [r,g,b].");
    }
    if (withAlpha && c.length === 3) { c.push(1); }
    if (!withAlpha && c.length === 4) { c.pop(); }
    return c;
};
AEMCP.hex = function (c) {
    function h(x) { var s = Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16); return s.length < 2 ? "0" + s : s; }
    return "#" + h(c[0]) + h(c[1]) + h(c[2]);
};

/* ------------------------------------------------------------------ properties */
AEMCP.PROP_ALIASES = {
    "transform": ["ADBE Transform Group"],
    "anchorpoint": ["ADBE Transform Group", "ADBE Anchor Point"], "anchor": ["ADBE Transform Group", "ADBE Anchor Point"],
    "position": ["ADBE Transform Group", "ADBE Position"],
    "xposition": ["ADBE Transform Group", "ADBE Position_0"], "yposition": ["ADBE Transform Group", "ADBE Position_1"],
    "zposition": ["ADBE Transform Group", "ADBE Position_2"],
    "scale": ["ADBE Transform Group", "ADBE Scale"],
    "rotation": ["ADBE Transform Group", "ADBE Rotate Z"], "zrotation": ["ADBE Transform Group", "ADBE Rotate Z"],
    "xrotation": ["ADBE Transform Group", "ADBE Rotate X"], "yrotation": ["ADBE Transform Group", "ADBE Rotate Y"],
    "orientation": ["ADBE Transform Group", "ADBE Orientation"],
    "opacity": ["ADBE Transform Group", "ADBE Opacity"],
    "pointofinterest": ["ADBE Transform Group", "ADBE Anchor Point"],
    "effects": ["ADBE Effect Parade"], "masks": ["ADBE Mask Parade"],
    "contents": ["ADBE Root Vectors Group"],
    "sourcetext": ["ADBE Text Properties", "ADBE Text Document"], "text": ["ADBE Text Properties"],
    "timeremap": ["ADBE Time Remapping"], "timeremapping": ["ADBE Time Remapping"],
    "audiolevels": ["ADBE Audio Group", "ADBE Audio Levels"], "audio": ["ADBE Audio Group"],
    "materialoptions": ["ADBE Material Options Group"], "geometryoptions": ["ADBE Extrsn Options Group"],
    "cameraoptions": ["ADBE Camera Options Group"], "lightoptions": ["ADBE Light Options Group"],
    "markers": ["ADBE Marker"], "marker": ["ADBE Marker"]
};
/** Find a direct child of a property group by matchName, display name (case-insensitive) or 1-based index. */
AEMCP.childProp = function (group, seg) {
    var p = null, i, n = AEMCP.u.norm(seg);
    if (/^\d+$/.test(String(seg))) {
        var idx = Number(seg);
        if (idx >= 1 && idx <= group.numProperties) { return group.property(idx); }
    }
    try { p = group.property(String(seg)); } catch (e) { p = null; }
    if (p) { return p; }
    for (i = 1; i <= group.numProperties; i++) {
        var c = group.property(i);
        if (AEMCP.u.norm(c.name) === n || AEMCP.u.norm(c.matchName) === n) { return c; }
    }
    return null;
};
/** Resolve a property on a layer from a path.
    path: "Position" | "Transform/Opacity" | "ADBE Effect Parade/Gaussian Blur/Blurriness" | "Effects/Glow/Glow Radius" |
          "Contents/Rectangle 1/Fill 1/Color" | "Masks/Mask 1/Mask Feather" | ["Effects", 1, "Amount"] */
AEMCP.getProp = function (layer, path) {
    if (path === undefined || path === null || path === "") { AEMCP.fail("Property path is required."); }
    if (typeof path === "object" && path.matchName) { path = path.matchName; }
    var segs = AEMCP.u.isArray(path) ? path.slice(0) : String(path).split("/");
    var first = AEMCP.u.norm(segs[0]);
    var alias = AEMCP.PROP_ALIASES[first];
    if (alias && !(alias.length === 1 && segs.length === 1 && first === "text" && !(layer instanceof TextLayer))) {
        segs = alias.concat(segs.slice(1));
    }
    var cur = layer, done = [];
    for (var i = 0; i < segs.length; i++) {
        var seg = segs[i];
        if (typeof seg === "string") { seg = AEMCP.u.trim(seg); }
        if (seg === "") { continue; }
        var next = AEMCP.childProp(cur, seg);
        // allow skipping the Transform group: "Position" directly on a layer
        if (!next && cur === layer) {
            var tg = layer.property("ADBE Transform Group");
            if (tg) { next = AEMCP.childProp(tg, seg); }
        }
        if (!next) {
            var avail = [];
            try { for (var k = 1; k <= cur.numProperties; k++) { avail.push(cur.property(k).name); } } catch (e2) {}
            AEMCP.fail("Property '" + seg + "' not found under '" + (done.length ? done.join("/") : layer.name) + "'." +
                (avail.length ? " Available: " + avail.join(", ") : ""));
        }
        cur = next;
        done.push(cur.name);
    }
    return cur;
};
AEMCP.propPath = function (prop) {
    var parts = [], p = prop;
    while (p && p.parentProperty) { parts.unshift(p.name); p = p.parentProperty; }
    return parts.join("/");
};
AEMCP.isLeaf = function (prop) { return prop.propertyType === PropertyType.PROPERTY; };
AEMCP.valueTypeName = function (prop) {
    if (!AEMCP.isLeaf(prop)) { return "group"; }
    return AEMCP.enumName(PropertyValueType, prop.propertyValueType);
};

/* ------------------------------------------------------------------ value conversion */
/** AE value -> plain JSON value */
AEMCP.toJSONValue = function (v) {
    if (v === null || v === undefined) { return null; }
    if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") { return v; }
    if (AEMCP.u.isArray(v)) { return AEMCP.u.map(v, function (x) { return typeof x === "number" ? AEMCP.u.round(x, 6) : AEMCP.toJSONValue(x); }); }
    if (v instanceof TextDocument) { return AEMCP.textDocToJSON(v); }
    if (v instanceof Shape) {
        return { vertices: v.vertices, inTangents: v.inTangents, outTangents: v.outTangents, closed: v.closed };
    }
    if (v instanceof MarkerValue) {
        return { comment: v.comment, duration: v.duration, chapter: v.chapter, url: v.url, frameTarget: v.frameTarget,
            cuePointName: v.cuePointName, label: v.label, protectedRegion: v.protectedRegion };
    }
    try { return String(v); } catch (e) { return null; }
};
AEMCP.textDocToJSON = function (td) {
    var o = { text: td.text };
    var keys = ["font", "fontSize", "fillColor", "strokeColor", "strokeWidth", "applyFill", "applyStroke", "tracking",
        "leading", "autoLeading", "fauxBold", "fauxItalic", "allCaps", "smallCaps", "baselineShift", "horizontalScale",
        "verticalScale", "boxText", "boxTextSize", "boxTextPos", "pointText", "strokeOverFill"];
    for (var i = 0; i < keys.length; i++) {
        try { var val = td[keys[i]]; if (val !== undefined) { o[keys[i]] = AEMCP.toJSONValue(val); } } catch (e) {}
    }
    try { o.justification = AEMCP.enumName(ParagraphJustification, td.justification); } catch (e2) {}
    return o;
};
/** Caps: AE 24.x+ uses fontCapsOption (allCaps/smallCaps became read-only in 26.x); older versions use the booleans. */
AEMCP.setTextCaps = function (td, allCaps, smallCaps) {
    var opt = null;
    try {
        if (typeof FontCapsOption !== "undefined") {
            opt = allCaps ? FontCapsOption.FONT_ALL_CAPS : (smallCaps ? FontCapsOption.FONT_SMALL_CAPS : FontCapsOption.FONT_NORMAL_CAPS);
            td.fontCapsOption = opt;
            return;
        }
    } catch (e) { opt = null; }
    if (allCaps !== undefined) { td.allCaps = !!allCaps; }
    if (smallCaps !== undefined) { td.smallCaps = !!smallCaps; }
};
/** Apply a JSON description onto a TextDocument (string = text only). */
AEMCP.applyTextDoc = function (td, v) {
    if (typeof v === "string") { td.text = v; return td; }
    if (v.text !== undefined) { td.text = String(v.text); }
    if (v.font !== undefined) { td.font = v.font; }
    if (v.fontSize !== undefined) { td.fontSize = v.fontSize; }
    if (v.fillColor !== undefined) { td.applyFill = true; td.fillColor = AEMCP.color(v.fillColor); }
    if (v.strokeColor !== undefined) { td.applyStroke = true; td.strokeColor = AEMCP.color(v.strokeColor); }
    if (v.strokeWidth !== undefined) { td.strokeWidth = v.strokeWidth; }
    if (v.applyFill !== undefined) { td.applyFill = !!v.applyFill; }
    if (v.applyStroke !== undefined) { td.applyStroke = !!v.applyStroke; }
    if (v.strokeOverFill !== undefined) { td.strokeOverFill = !!v.strokeOverFill; }
    if (v.tracking !== undefined) { td.tracking = v.tracking; }
    if (v.leading !== undefined) { td.autoLeading = false; td.leading = v.leading; }
    if (v.autoLeading !== undefined) { td.autoLeading = !!v.autoLeading; }
    if (v.fauxBold !== undefined) { td.fauxBold = !!v.fauxBold; }
    if (v.fauxItalic !== undefined) { td.fauxItalic = !!v.fauxItalic; }
    if (v.allCaps !== undefined || v.smallCaps !== undefined) { AEMCP.setTextCaps(td, v.allCaps, v.smallCaps); }
    if (v.baselineShift !== undefined) { td.baselineShift = v.baselineShift; }
    if (v.horizontalScale !== undefined) { td.horizontalScale = v.horizontalScale; }
    if (v.verticalScale !== undefined) { td.verticalScale = v.verticalScale; }
    if (v.justification !== undefined) {
        var j = String(v.justification).toUpperCase();
        var map = { LEFT: "LEFT_JUSTIFY", CENTER: "CENTER_JUSTIFY", RIGHT: "RIGHT_JUSTIFY", JUSTIFY: "FULL_JUSTIFY_LASTLINE_LEFT" };
        td.justification = AEMCP.enumValue(ParagraphJustification, map[j] || j, "justification");
    }
    return td;
};
/** JSON value -> value suitable for prop.setValue(). Handles colors (hex), shapes, text documents, markers, 1D/ND. */
AEMCP.fromJSONValue = function (prop, v) {
    var t = prop.propertyValueType;
    if (t === PropertyValueType.COLOR) { return AEMCP.color(v, true); }
    if (t === PropertyValueType.SHAPE) {
        if (v instanceof Shape) { return v; }
        var s = new Shape();
        s.vertices = v.vertices;
        if (v.inTangents) { s.inTangents = v.inTangents; }
        if (v.outTangents) { s.outTangents = v.outTangents; }
        s.closed = v.closed === undefined ? true : !!v.closed;
        return s;
    }
    if (t === PropertyValueType.TEXT_DOCUMENT) {
        var td = prop.value;
        return AEMCP.applyTextDoc(td, v);
    }
    if (t === PropertyValueType.MARKER) {
        var mv = new MarkerValue(typeof v === "string" ? v : (v.comment || ""));
        if (typeof v === "object") {
            if (v.duration !== undefined) { mv.duration = v.duration; }
            if (v.chapter !== undefined) { mv.chapter = v.chapter; }
            if (v.url !== undefined) { mv.url = v.url; }
            if (v.label !== undefined) { mv.label = v.label; }
        }
        return mv;
    }
    if (t === PropertyValueType.OneD || t === PropertyValueType.CUSTOM_VALUE || t === PropertyValueType.NO_VALUE) {
        if (AEMCP.u.isArray(v)) { return v[0]; }
        if (typeof v === "boolean") { return v ? 1 : 0; }
        return v;
    }
    // ND spatial / non-spatial: accept scalar for uniform scale-like props
    if (!AEMCP.u.isArray(v)) {
        var cur = prop.value, arr = [];
        for (var i = 0; i < cur.length; i++) { arr.push(Number(v)); }
        return arr;
    }
    // allow [x,y] for a 3D property -> keep current z
    if (AEMCP.u.isArray(prop.value) && v.length < prop.value.length) {
        var full = prop.value.slice(0);
        for (var j = 0; j < v.length; j++) { full[j] = v[j]; }
        return full;
    }
    return v;
};

/* ------------------------------------------------------------------ describers */
AEMCP.describeItem = function (it) {
    var o = { id: it.id, name: it.name, type: AEMCP.itemType(it), path: AEMCP.itemPath(it), label: it.label,
        comment: it.comment, selected: it.selected };
    try { o.parentFolderId = it.parentFolder.id; } catch (e) {}
    if (it instanceof CompItem || it instanceof FootageItem) { // AVItem/Item are not globals in AE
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
};
AEMCP.describeComp = function (c) {
    var o = { id: c.id, name: c.name, width: c.width, height: c.height, pixelAspect: c.pixelAspect,
        frameRate: AEMCP.u.round(c.frameRate, 4), duration: AEMCP.u.round(c.duration, 4),
        frames: Math.round(c.duration * c.frameRate), numLayers: c.numLayers,
        bgColor: AEMCP.hex(c.bgColor), time: AEMCP.u.round(c.time, 4),
        workAreaStart: AEMCP.u.round(c.workAreaStart, 4), workAreaDuration: AEMCP.u.round(c.workAreaDuration, 4),
        displayStartTime: c.displayStartTime, motionBlur: c.motionBlur, frameBlending: c.frameBlending,
        resolutionFactor: c.resolutionFactor, shutterAngle: c.shutterAngle, path: AEMCP.itemPath(c) };
    try { o.renderer = c.renderer; } catch (e) {}
    return o;
};
AEMCP.describeLayer = function (L) {
    var o = { index: L.index, name: L.name, type: AEMCP.layerType(L), enabled: L.enabled, solo: L.solo, shy: L.shy,
        locked: L.locked, inPoint: AEMCP.u.round(L.inPoint, 4), outPoint: AEMCP.u.round(L.outPoint, 4),
        startTime: AEMCP.u.round(L.startTime, 4), stretch: L.stretch, label: L.label, comment: L.comment,
        selected: L.selected };
    try { o.id = L.id; } catch (e0) {}
    o.parent = L.parent ? { index: L.parent.index, name: L.parent.name } : null;
    if (L instanceof AVLayer) {
        o.threeD = L.threeDLayer; o.blendingMode = AEMCP.enumName(BlendingMode, L.blendingMode);
        o.adjustmentLayer = L.adjustmentLayer; o.guideLayer = L.guideLayer; o.motionBlur = L.motionBlur;
        o.collapseTransformation = L.collapseTransformation; o.timeRemapEnabled = L.timeRemapEnabled;
        o.width = L.width; o.height = L.height; o.hasVideo = L.hasVideo; o.hasAudio = L.hasAudio;
        o.audioEnabled = L.audioEnabled;
        try { o.trackMatteType = AEMCP.enumName(TrackMatteType, L.trackMatteType); } catch (e1) {}
        try { if (L.trackMatteLayer) { o.trackMatteLayer = L.trackMatteLayer.name; } } catch (e2) {}
        if (L.source) { o.source = { id: L.source.id, name: L.source.name }; }
    }
    try { o.numEffects = L.property("ADBE Effect Parade").numProperties; } catch (e3) {}
    try { o.numMasks = L.property("ADBE Mask Parade").numProperties; } catch (e4) {}
    try {
        var t = L.property("ADBE Transform Group");
        o.transform = {
            anchorPoint: AEMCP.toJSONValue(t.property("ADBE Anchor Point").value),
            position: AEMCP.toJSONValue(t.property("ADBE Position").value),
            scale: AEMCP.toJSONValue(t.property("ADBE Scale").value),
            rotation: AEMCP.u.round(t.property("ADBE Rotate Z").value, 4),
            opacity: AEMCP.u.round(t.property("ADBE Opacity").value, 4)
        };
    } catch (e5) {}
    if (L instanceof TextLayer) {
        try { o.text = L.property("ADBE Text Properties").property("ADBE Text Document").value.text; } catch (e6) {}
    }
    return o;
};
AEMCP.describeProp = function (prop, withValue) {
    var o = { name: prop.name, matchName: prop.matchName, path: AEMCP.propPath(prop), index: prop.propertyIndex,
        kind: AEMCP.enumName(PropertyType, prop.propertyType) };
    try { o.enabled = prop.enabled; } catch (e0) {}
    if (AEMCP.isLeaf(prop)) {
        o.valueType = AEMCP.valueTypeName(prop);
        o.numKeys = prop.numKeys;
        o.canVaryOverTime = prop.canVaryOverTime;
        o.canSetExpression = prop.canSetExpression;
        if (prop.canSetExpression) { o.expression = prop.expression; o.expressionEnabled = prop.expressionEnabled; if (prop.expressionError) { o.expressionError = prop.expressionError; } }
        try { o.dimensionsSeparated = prop.dimensionsSeparated; } catch (e1) {}
        if (withValue !== false && prop.propertyValueType !== PropertyValueType.NO_VALUE) {
            try { o.value = AEMCP.toJSONValue(prop.value); } catch (e2) {}
        }
        try { if (prop.hasMin) { o.min = prop.minValue; } if (prop.hasMax) { o.max = prop.maxValue; } } catch (e3) {}
        try { if (prop.isDropdownEffect) { o.dropdownItems = prop.propertyParameters; } } catch (e4) {}
    } else {
        o.numProperties = prop.numProperties;
    }
    return o;
};
/** Shallow/recursive property tree for a layer or group. depth: levels to expand (default 2). */
AEMCP.propTree = function (group, depth, withValues) {
    var out = [];
    if (depth <= 0) { return out; }
    for (var i = 1; i <= group.numProperties; i++) {
        var p = group.property(i);
        var d = AEMCP.describeProp(p, withValues);
        if (!AEMCP.isLeaf(p) && depth > 1) { d.children = AEMCP.propTree(p, depth - 1, withValues); }
        out.push(d);
    }
    return out;
};

/* ------------------------------------------------------------------ files */
AEMCP.readText = function (path) {
    var f = new File(path);
    f.encoding = "UTF-8";
    if (!f.open("r")) { AEMCP.fail("Cannot read " + path); }
    var s = f.read();
    f.close();
    return s;
};
AEMCP.writeText = function (path, text) {
    var f = new File(path);
    f.encoding = "UTF-8";
    f.lineFeed = "Unix";
    if (!f.open("w")) { throw new Error("Cannot write " + path + " - enable Preferences > Scripting & Expressions > 'Allow Scripts to Write Files and Access Network'."); }
    f.write(text);
    f.close();
};
/** Write via temp file + rename so the reader never sees a half-written file. */
AEMCP.writeAtomic = function (path, text) {
    var tmp = path + ".tmp";
    AEMCP.writeText(tmp, text);
    var dest = new File(path);
    if (dest.exists) { dest.remove(); }
    var t = new File(tmp);
    if (!t.rename(dest.name)) { AEMCP.writeText(path, text); try { t.remove(); } catch (e) {} }
};
AEMCP.bridgeDir = function () {
    var f = new Folder(Folder.userData.fsName + "/ae-mcp-pro/bridge");
    if (!f.exists) { f.create(); }
    return f.fsName;
};
/** Scratch folder for previews/exports. */
AEMCP.tempDir = function () {
    var f = new Folder(Folder.userData.fsName + "/ae-mcp-pro/tmp");
    if (!f.exists) { f.create(); }
    return f.fsName;
};

/* ------------------------------------------------------------------ dispatcher */
AEMCP.call = function (name, args) {
    var fn = AEMCP.handlers[name];
    if (!fn) { AEMCP.fail("Unknown command '" + name + "' (AE library v" + AEMCP.version + ")."); }
    return fn(args || {});
};
/** request: {id, command, args} as JSON text -> response JSON text. Never throws. */
AEMCP.dispatch = function (reqText) {
    var req = null, t0 = new Date().getTime(), res, undo = false, dialogs = false;
    try {
        req = AEMCP.json.parse(reqText);
        var meta = AEMCP.meta[req.command] || {};
        try { app.beginSuppressDialogs(); dialogs = true; } catch (eD) {}
        if (meta.undo !== false && app.project) { app.beginUndoGroup("MCP: " + req.command); undo = true; }
        var result = AEMCP.call(req.command, req.args);
        res = { id: req.id, ok: true, result: result === undefined ? null : result };
    } catch (e) {
        res = { id: req ? req.id : null, ok: false,
            error: { message: e.aemcp ? e.message : (e.toString() + (e.line ? " (line " + e.line + ")" : "")), command: req ? req.command : null } };
    }
    if (undo) { try { app.endUndoGroup(); } catch (eU) {} }
    if (dialogs) { try { app.endSuppressDialogs(false); } catch (eS) {} }
    res.ms = new Date().getTime() - t0;
    res.aeVersion = app.version;
    try { return AEMCP.json.stringify(res); } catch (eJ) {
        return AEMCP.json.stringify({ id: res.id, ok: false, error: { message: "Result not serializable: " + eJ.toString() } });
    }
};
/** Direct mode entry: read request file, write response file. */
AEMCP.runFiles = function (reqPath, resPath) {
    var out;
    // The server deletes the request when it gives up waiting (timeout): a late-running stub must do nothing.
    if (!(new File(reqPath)).exists) { return; }
    try { out = AEMCP.dispatch(AEMCP.readText(reqPath)); }
    catch (e) { out = AEMCP.json.stringify({ ok: false, error: { message: e.toString() } }); }
    AEMCP.writeAtomic(resPath, out);
};
