/* shapes: shape layers, shape contents (paths, fills, strokes, gradients, modifiers), SVG import, masks.
   Group paths: '/'-separated names of Vector Groups below the layer's Contents, e.g. "Logo/Circle". "" = Contents root.
   The matching AE property path for generic property tools is "Contents/Logo/Contents/Circle/...". */
(function () {
    var KAPPA = 0.5522847498;
    var MN = {
        root: "ADBE Root Vectors Group", group: "ADBE Vector Group", contents: "ADBE Vectors Group",
        xform: "ADBE Vector Transform Group",
        rect: "ADBE Vector Shape - Rect", ellipse: "ADBE Vector Shape - Ellipse", star: "ADBE Vector Shape - Star",
        path: "ADBE Vector Shape - Group",
        fill: "ADBE Vector Graphic - Fill", stroke: "ADBE Vector Graphic - Stroke",
        gfill: "ADBE Vector Graphic - G-Fill", gstroke: "ADBE Vector Graphic - G-Stroke",
        trim: "ADBE Vector Filter - Trim", repeater: "ADBE Vector Filter - Repeater", offset: "ADBE Vector Filter - Offset",
        rc: "ADBE Vector Filter - RC", merge: "ADBE Vector Filter - Merge", roughen: "ADBE Vector Filter - Roughen",
        zigzag: "ADBE Vector Filter - Zigzag", twist: "ADBE Vector Filter - Twist", pb: "ADBE Vector Filter - PB",
        masks: "ADBE Mask Parade", mask: "ADBE Mask Atom"
    };
    var TYPE_BY_MN = {};
    TYPE_BY_MN[MN.group] = "group"; TYPE_BY_MN[MN.rect] = "rect"; TYPE_BY_MN[MN.ellipse] = "ellipse";
    TYPE_BY_MN[MN.star] = "star"; TYPE_BY_MN[MN.path] = "path"; TYPE_BY_MN[MN.fill] = "fill";
    TYPE_BY_MN[MN.stroke] = "stroke"; TYPE_BY_MN[MN.gfill] = "gradient_fill"; TYPE_BY_MN[MN.gstroke] = "gradient_stroke";
    TYPE_BY_MN[MN.trim] = "trim_paths"; TYPE_BY_MN[MN.repeater] = "repeater"; TYPE_BY_MN[MN.offset] = "offset_paths";
    TYPE_BY_MN[MN.rc] = "round_corners"; TYPE_BY_MN[MN.merge] = "merge_paths"; TYPE_BY_MN[MN.roughen] = "wiggle_paths";
    TYPE_BY_MN[MN.zigzag] = "zig_zag"; TYPE_BY_MN[MN.twist] = "twist"; TYPE_BY_MN[MN.pb] = "pucker_bloat";
    TYPE_BY_MN["ADBE Vector Filter - Wiggler"] = "wiggle_transform";

    var R = AEMCP.u.round;

    /* ---------------------------------------------------------------- small helpers */
    function has(o, k) { return AEMCP.u.has(o, k); }
    function num(v, d) { return (v === undefined || v === null || v === "" || isNaN(Number(v))) ? d : Number(v); }
    function vec2(v, d, label) {
        if (v === undefined || v === null) { return d; }
        if (typeof v === "number") { return [v, v]; }
        if (!AEMCP.u.isArray(v) || v.length < 2 || isNaN(Number(v[0])) || isNaN(Number(v[1]))) {
            AEMCP.fail("'" + label + "' must be [x, y] (or a single number).");
        }
        return [Number(v[0]), Number(v[1])];
    }
    function isNone(v) { return v === false || v === "none" || v === "None" || v === "NONE"; }
    function roundArr(a) { var o = []; for (var i = 0; i < a.length; i++) { o.push(R(a[i], 3)); } return o; }
    function setP(group, mn, v) { var p = group.property(mn); p.setValue(v); return p; }
    function propVal(group, mn) { try { var v = group.property(mn).value; return AEMCP.u.isArray(v) ? roundArr(v) : (typeof v === "number" ? R(v, 3) : v); } catch (e) { return null; } }
    function pick(map, v, label) {
        var k = AEMCP.u.norm(v);
        if (map[k] !== undefined) { return map[k]; }
        var valid = [];
        for (var p in map) { if (map.hasOwnProperty(p)) { valid.push(p); } }
        AEMCP.fail("Unknown " + label + " '" + v + "'. Valid: " + valid.join(", "));
    }
    var LINECAP = { butt: 1, round: 2, projecting: 3, square: 3 };
    var LINEJOIN = { miter: 1, round: 2, bevel: 3 };
    var FILLRULE = { nonzero: 1, evenodd: 2 };
    var COMPOSITE = { belowprevious: 1, below: 1, abovepreviousinsamegroup: 2, above: 2 };
    var GRADTYPE = { linear: 1, radial: 2 };
    var MERGEMODE = { merge: 1, add: 2, subtract: 3, intersect: 4, excludeintersections: 5, exclude: 5 };
    var TRIMMULTI = { simultaneously: 1, individually: 2 };
    var POINTTYPE = { corner: 1, smooth: 2 };
    var REPCOMP = { below: 1, above: 2 };

    function shapeLayer(comp, ref) {
        var L = AEMCP.getLayer(comp, ref);
        if (!(L instanceof ShapeLayer)) {
            AEMCP.fail("Layer '" + L.name + "' is a " + AEMCP.layerType(L) + " layer, not a shape layer. Use create_shape_layer first (or add_mask for masks on any layer).");
        }
        return L;
    }
    function childNames(contents) {
        var o = [];
        for (var i = 1; i <= contents.numProperties; i++) { o.push(contents.property(i).name); }
        return o;
    }
    function groupChildren(contents) {
        var o = [];
        for (var i = 1; i <= contents.numProperties; i++) { if (contents.property(i).matchName === MN.group) { o.push(contents.property(i).name); } }
        return o;
    }
    function isContentsSeg(s) {
        var n = AEMCP.u.norm(s);
        return n === "contents" || n === AEMCP.u.norm(MN.root) || n === AEMCP.u.norm(MN.contents);
    }
    function segsOf(p) {
        var raw = AEMCP.u.isArray(p) ? p.slice(0) : String(p).split("/"), out = [];
        for (var i = 0; i < raw.length; i++) {
            var s = typeof raw[i] === "string" ? AEMCP.u.trim(raw[i]) : raw[i];
            if (s === "" || s === null || s === undefined) { continue; }
            if (typeof s === "string" && isContentsSeg(s)) { continue; }
            out.push(s);
        }
        return out;
    }
    /** Child of a contents group by 1-based index, exact name, or case-insensitive name. */
    function findChild(contents, s, onlyGroups) {
        var i, c;
        if (typeof s === "number" || /^\d+$/.test(String(s))) {
            var idx = Number(s);
            if (idx >= 1 && idx <= contents.numProperties) {
                c = contents.property(idx);
                if (!onlyGroups || c.matchName === MN.group) { return c; }
            }
        }
        for (i = 1; i <= contents.numProperties; i++) {
            c = contents.property(i);
            if (c.name === String(s) && (!onlyGroups || c.matchName === MN.group)) { return c; }
        }
        for (i = 1; i <= contents.numProperties; i++) {
            c = contents.property(i);
            if (c.name.toLowerCase() === String(s).toLowerCase() && (!onlyGroups || c.matchName === MN.group)) { return c; }
        }
        return null;
    }
    /** Resolve a group path -> { contents: PropertyGroup to add into, group: Vector Group or null (root), path } */
    function resolveContents(L, gp) {
        var cur = L.property(MN.root), names = [], grp = null;
        if (gp === undefined || gp === null || gp === "") { return { contents: cur, group: null, path: "" }; }
        var segs = segsOf(gp);
        for (var i = 0; i < segs.length; i++) {
            var g = findChild(cur, segs[i], true);
            if (!g) {
                var gs = groupChildren(cur);
                AEMCP.fail("No shape group '" + segs[i] + "' under '" + (names.length ? names.join("/") : "Contents") + "' of layer '" + L.name +
                    "'. Groups there: " + (gs.length ? gs.join(", ") : "(none)") + ". Use list_shape_contents to see the tree.");
            }
            names.push(g.name);
            grp = g;
            cur = g.property(MN.contents);
        }
        return { contents: cur, group: grp, path: names.join("/") };
    }
    /** Group path (names of Vector Group ancestors) of any property inside a shape layer's Contents. */
    function groupPathOf(prop) {
        var parts = [], p = prop;
        while (p && p.parentProperty) {
            if (p.matchName === MN.group) { parts.unshift(p.name); }
            p = p.parentProperty;
        }
        return parts.join("/");
    }
    function uniqueName(contents, base) {
        var names = childNames(contents), name = base, n = 2;
        while (AEMCP.u.indexOf(names, name) >= 0) { name = base + " " + n; n++; }
        return name;
    }
    function itemRef(prop) {
        return { name: prop.name, type: TYPE_BY_MN[prop.matchName] || prop.matchName, propertyPath: AEMCP.propPath(prop), groupPath: groupPathOf(prop) };
    }

    /* ---------------------------------------------------------------- geometry builders (absolute coordinates) */
    function mkShape(v, it, ot, closed) {
        var s = new Shape();
        s.vertices = v; s.inTangents = it; s.outTangents = ot; s.closed = closed;
        return s;
    }
    function ellipseGeom(cx, cy, w, h) {
        var rx = w / 2, ry = h / 2, kx = rx * KAPPA, ky = ry * KAPPA;
        return {
            v: [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]],
            it: [[-kx, 0], [0, -ky], [kx, 0], [0, ky]],
            ot: [[kx, 0], [0, ky], [-kx, 0], [0, -ky]], closed: true
        };
    }
    function rectGeom(cx, cy, w, h, rx, ry) {
        var l = cx - w / 2, t = cy - h / 2, r = cx + w / 2, b = cy + h / 2;
        rx = Math.min(Math.abs(num(rx, 0)), Math.abs(w) / 2);
        ry = Math.min(Math.abs(num(ry, rx)), Math.abs(h) / 2);
        if (!rx || !ry) {
            return { v: [[l, t], [r, t], [r, b], [l, b]], it: [[0, 0], [0, 0], [0, 0], [0, 0]], ot: [[0, 0], [0, 0], [0, 0], [0, 0]], closed: true };
        }
        var kx = rx * KAPPA, ky = ry * KAPPA;
        return {
            v: [[l + rx, t], [r - rx, t], [r, t + ry], [r, b - ry], [r - rx, b], [l + rx, b], [l, b - ry], [l, t + ry]],
            it: [[-kx, 0], [0, 0], [0, -ky], [0, 0], [kx, 0], [0, 0], [0, ky], [0, 0]],
            ot: [[0, 0], [kx, 0], [0, 0], [0, ky], [0, 0], [-kx, 0], [0, 0], [0, -ky]], closed: true
        };
    }
    function zeros(n) { var o = []; for (var i = 0; i < n; i++) { o.push([0, 0]); } return o; }
    function pathGeom(a) {
        var v = a.vertices;
        if (!AEMCP.u.isArray(v) || v.length < 1) { AEMCP.fail("'vertices' must be an array of [x, y] points (at least 2 for a visible path)."); }
        var vv = [];
        for (var i = 0; i < v.length; i++) { vv.push(vec2(v[i], null, "vertices[" + i + "]")); }
        function tang(t, label) {
            if (!t) { return zeros(vv.length); }
            if (t.length !== vv.length) { AEMCP.fail("'" + label + "' must have the same length as 'vertices' (" + vv.length + ")."); }
            var o = [];
            for (var j = 0; j < t.length; j++) { o.push(vec2(t[j], null, label + "[" + j + "]")); }
            return o;
        }
        return { v: vv, it: tang(a.inTangents, "inTangents"), ot: tang(a.outTangents, "outTangents"), closed: a.closed === undefined ? true : !!a.closed };
    }
    function geomToShape(g) { return mkShape(g.v, g.it, g.ot, g.closed); }

    /* ---------------------------------------------------------------- contents builders */
    function applyFill(gc, o) {
        var f = gc.addProperty(MN.fill);
        if (o.name) { f.name = o.name; }
        setP(f, "ADBE Vector Fill Color", AEMCP.color(has(o, "color") ? o.color : "#FFFFFF", true));
        if (has(o, "opacity")) { setP(f, "ADBE Vector Fill Opacity", Number(o.opacity)); }
        if (has(o, "fillRule")) { setP(f, "ADBE Vector Fill Rule", pick(FILLRULE, o.fillRule, "fillRule")); }
        if (has(o, "composite")) { setP(f, "ADBE Vector Composite Order", pick(COMPOSITE, o.composite, "composite")); }
        return f;
    }
    function applyStrokeSettings(s, o) {
        if (has(o, "width")) { setP(s, "ADBE Vector Stroke Width", Number(o.width)); }
        if (has(o, "opacity")) { setP(s, "ADBE Vector Stroke Opacity", Number(o.opacity)); }
        if (has(o, "lineCap")) { setP(s, "ADBE Vector Stroke Line Cap", pick(LINECAP, o.lineCap, "lineCap")); }
        if (has(o, "lineJoin")) { setP(s, "ADBE Vector Stroke Line Join", pick(LINEJOIN, o.lineJoin, "lineJoin")); }
        if (has(o, "miterLimit")) { setP(s, "ADBE Vector Stroke Miter Limit", Number(o.miterLimit)); }
        if (has(o, "composite")) { setP(s, "ADBE Vector Composite Order", pick(COMPOSITE, o.composite, "composite")); }
        if (has(o, "dashes")) {
            var d = o.dashes;
            if (!AEMCP.u.isArray(d)) { d = [d]; }
            if (d.length > 6) { AEMCP.fail("'dashes' supports at most 6 values: [dash, gap, dash, gap, dash, gap]."); }
            for (var i = 0; i < d.length; i++) {
                var mn = (i % 2 === 0 ? "ADBE Vector Stroke Dash " : "ADBE Vector Stroke Gap ") + (Math.floor(i / 2) + 1);
                var dg = s.property("ADBE Vector Stroke Dashes");
                var dp = dg.canAddProperty(mn) ? dg.addProperty(mn) : dg.property(mn);
                dp.setValue(Number(d[i]));
            }
            if (has(o, "dashOffset")) {
                var dg2 = s.property("ADBE Vector Stroke Dashes");
                var op = dg2.canAddProperty("ADBE Vector Stroke Offset") ? dg2.addProperty("ADBE Vector Stroke Offset") : dg2.property("ADBE Vector Stroke Offset");
                op.setValue(Number(o.dashOffset));
            }
        }
    }
    function applyStroke(gc, o) {
        var s = gc.addProperty(MN.stroke);
        if (o.name) { s.name = o.name; }
        setP(s, "ADBE Vector Stroke Color", AEMCP.color(has(o, "color") ? o.color : "#FFFFFF", true));
        applyStrokeSettings(s, o);
        return s;
    }
    function applyGradient(gc, o, asStroke) {
        var g = gc.addProperty(asStroke ? MN.gstroke : MN.gfill);
        if (o.name) { g.name = o.name; }
        if (has(o, "type")) { setP(g, "ADBE Vector Grad Type", pick(GRADTYPE, o.type, "gradient type")); }
        if (has(o, "startPoint")) { setP(g, "ADBE Vector Grad Start Pt", vec2(o.startPoint, null, "startPoint")); }
        if (has(o, "endPoint")) { setP(g, "ADBE Vector Grad End Pt", vec2(o.endPoint, null, "endPoint")); }
        if (has(o, "highlightLength")) { setP(g, "ADBE Vector Grad HiLite Length", Number(o.highlightLength)); }
        if (has(o, "highlightAngle")) { setP(g, "ADBE Vector Grad HiLite Angle", Number(o.highlightAngle)); }
        if (has(o, "opacity")) { setP(g, asStroke ? "ADBE Vector Stroke Opacity" : "ADBE Vector Fill Opacity", Number(o.opacity)); }
        if (!asStroke && has(o, "fillRule")) { setP(g, "ADBE Vector Fill Rule", pick(FILLRULE, o.fillRule, "fillRule")); }
        if (asStroke) { applyStrokeSettings(g, o); }
        return g;
    }
    /** Shape path item inside a group's contents; geometry centered on the group origin. */
    function addPathItem(gc, a) {
        var t = String(a.type || "rect").toLowerCase(), p, size, outer;
        if (t === "rectangle") { t = "rect"; }
        if (t === "circle" || t === "oval") { t = "ellipse"; }
        if (t === "rect") {
            p = gc.addProperty(MN.rect);
            setP(p, "ADBE Vector Rect Size", vec2(a.size, [100, 100], "size"));
            if (has(a, "roundness")) { setP(p, "ADBE Vector Rect Roundness", Number(a.roundness)); }
        } else if (t === "ellipse") {
            p = gc.addProperty(MN.ellipse);
            setP(p, "ADBE Vector Ellipse Size", vec2(a.size, [100, 100], "size"));
        } else if (t === "star" || t === "polygon") {
            p = gc.addProperty(MN.star);
            size = vec2(a.size, null, "size");
            outer = num(a.outerRadius, size ? Math.min(size[0], size[1]) / 2 : 50);
            setP(p, "ADBE Vector Star Type", t === "star" ? 1 : 2);
            setP(p, "ADBE Vector Star Points", num(a.points, t === "star" ? 5 : 6));
            setP(p, "ADBE Vector Star Outer Radius", outer);
            if (t === "star") { setP(p, "ADBE Vector Star Inner Radius", num(a.innerRadius, outer / 2)); }
            if (has(a, "rotation")) { setP(p, "ADBE Vector Star Rotation", Number(a.rotation)); }
            if (t === "star" && has(a, "innerRoundness")) { setP(p, "ADBE Vector Star Inner Roundess", Number(a.innerRoundness)); }
            if (has(a, "outerRoundness") || has(a, "roundness")) { setP(p, "ADBE Vector Star Outer Roundess", Number(has(a, "outerRoundness") ? a.outerRoundness : a.roundness)); }
        } else if (t === "path") {
            p = gc.addProperty(MN.path);
            setP(p, "ADBE Vector Shape", geomToShape(pathGeom(a)));
        } else {
            AEMCP.fail("Unknown shape type '" + a.type + "'. Valid: rect, ellipse, star, polygon, path.");
        }
        if (has(a, "pathName")) { p.name = String(a.pathName); }
        return { type: t, name: p.name };
    }
    /** One shape = one Vector Group: path + stroke + fill (stroke drawn above fill). */
    function buildShapeGroup(contents, a) {
        var t = String(a.type || "rect").toLowerCase();
        var base = a.groupName || a.name || (t.charAt(0).toUpperCase() + t.substr(1));
        var gname = uniqueName(contents, String(base));
        var g = contents.addProperty(MN.group);
        g.name = gname;
        var gi = g.propertyIndex;
        var gc = g.property(MN.contents);
        var pathInfo = addPathItem(gc, a);
        var fillSpec = a.fill, strokeSpec = a.stroke;
        var wantStroke = strokeSpec !== undefined && strokeSpec !== null && !isNone(strokeSpec);
        var wantFill = (fillSpec === undefined || fillSpec === null) ? !wantStroke : !isNone(fillSpec);
        if (wantStroke) {
            applyStroke(contents.property(gi).property(MN.contents), { color: strokeSpec, width: num(a.strokeWidth, 2), opacity: a.strokeOpacity,
                lineCap: a.lineCap, lineJoin: a.lineJoin, dashes: a.dashes });
        }
        if (wantFill) {
            applyFill(contents.property(gi).property(MN.contents), { color: (fillSpec === undefined || fillSpec === null) ? "#FFFFFF" : fillSpec, opacity: a.fillOpacity, fillRule: a.fillRule });
        }
        g = contents.property(gi);
        if (has(a, "position")) { setP(g.property(MN.xform), "ADBE Vector Position", vec2(a.position, null, "position")); }
        if (has(a, "groupRotation")) { setP(g.property(MN.xform), "ADBE Vector Rotation", Number(a.groupRotation)); }
        if (has(a, "groupOpacity")) { setP(g.property(MN.xform), "ADBE Vector Group Opacity", Number(a.groupOpacity)); }
        return { groupName: g.name, groupPath: groupPathOf(g), propertyPath: AEMCP.propPath(g), pathItem: pathInfo.name, type: pathInfo.type,
            fill: wantFill, stroke: wantStroke };
    }
    function briefLayer(L) {
        var o = { index: L.index, name: L.name, type: AEMCP.layerType(L) };
        try { o.id = L.id; } catch (e) {}
        try { o.position = roundArr(L.property("ADBE Transform Group").property("ADBE Position").value); } catch (e2) {}
        return o;
    }

    /* ---------------------------------------------------------------- describe contents */
    function describeItem(p, depth, detail) {
        var mn = p.matchName, o = { name: p.name, type: TYPE_BY_MN[mn] || mn };
        try { if (!p.enabled) { o.enabled = false; } } catch (e0) {}
        if (mn === MN.group) {
            o.groupPath = groupPathOf(p);
            var tg = p.property(MN.xform);
            o.transform = { position: propVal(tg, "ADBE Vector Position"), anchorPoint: propVal(tg, "ADBE Vector Anchor"),
                scale: propVal(tg, "ADBE Vector Scale"), rotation: propVal(tg, "ADBE Vector Rotation"), opacity: propVal(tg, "ADBE Vector Group Opacity") };
            if (depth > 0) { o.children = describeContents(p.property(MN.contents), depth - 1, detail); }
            else { o.numChildren = p.property(MN.contents).numProperties; }
        } else if (mn === MN.rect) {
            o.size = propVal(p, "ADBE Vector Rect Size"); o.position = propVal(p, "ADBE Vector Rect Position"); o.roundness = propVal(p, "ADBE Vector Rect Roundness");
        } else if (mn === MN.ellipse) {
            o.size = propVal(p, "ADBE Vector Ellipse Size"); o.position = propVal(p, "ADBE Vector Ellipse Position");
        } else if (mn === MN.star) {
            o.type = propVal(p, "ADBE Vector Star Type") === 2 ? "polygon" : "star";
            o.points = propVal(p, "ADBE Vector Star Points"); o.outerRadius = propVal(p, "ADBE Vector Star Outer Radius");
            if (o.type === "star") { o.innerRadius = propVal(p, "ADBE Vector Star Inner Radius"); }
            o.rotation = propVal(p, "ADBE Vector Star Rotation"); o.position = propVal(p, "ADBE Vector Star Position");
        } else if (mn === MN.path) {
            var sp = p.property("ADBE Vector Shape"), sh = sp.value;
            o.vertexCount = sh.vertices.length; o.closed = sh.closed;
            if (sp.numKeys) { o.numKeys = sp.numKeys; }
            if (detail) { o.path = AEMCP.toJSONValue(sh); }
        } else if (mn === MN.fill) {
            o.color = AEMCP.hex(p.property("ADBE Vector Fill Color").value); o.opacity = propVal(p, "ADBE Vector Fill Opacity");
            if (propVal(p, "ADBE Vector Fill Rule") === 2) { o.fillRule = "evenodd"; }
        } else if (mn === MN.stroke) {
            o.color = AEMCP.hex(p.property("ADBE Vector Stroke Color").value); o.width = propVal(p, "ADBE Vector Stroke Width");
            o.opacity = propVal(p, "ADBE Vector Stroke Opacity");
            var dsh = dashesOf(p);
            if (dsh) { o.dashes = dsh; }
        } else if (mn === MN.gfill || mn === MN.gstroke) {
            o.gradientType = propVal(p, "ADBE Vector Grad Type") === 2 ? "radial" : "linear";
            o.startPoint = propVal(p, "ADBE Vector Grad Start Pt"); o.endPoint = propVal(p, "ADBE Vector Grad End Pt");
            if (mn === MN.gstroke) { o.width = propVal(p, "ADBE Vector Stroke Width"); }
        } else if (mn === MN.trim) {
            o.start = propVal(p, "ADBE Vector Trim Start"); o.end = propVal(p, "ADBE Vector Trim End"); o.offset = propVal(p, "ADBE Vector Trim Offset");
            if (p.property("ADBE Vector Trim End").numKeys || p.property("ADBE Vector Trim Start").numKeys) { o.animated = true; }
        } else if (mn === MN.repeater) {
            o.copies = propVal(p, "ADBE Vector Repeater Copies"); o.offset = propVal(p, "ADBE Vector Repeater Offset");
        } else if (mn === MN.offset) {
            o.amount = propVal(p, "ADBE Vector Offset Amount");
        } else if (mn === MN.rc) {
            o.radius = propVal(p, "ADBE Vector RoundCorner Radius");
        } else if (mn === MN.merge) {
            var mm = propVal(p, "ADBE Vector Merge Type");
            o.mode = ["", "merge", "add", "subtract", "intersect", "exclude_intersections"][mm] || mm;
        } else if (mn === MN.roughen) {
            o.size = propVal(p, "ADBE Vector Roughen Size"); o.detail = propVal(p, "ADBE Vector Roughen Detail");
        } else if (mn === MN.zigzag) {
            o.size = propVal(p, "ADBE Vector Zigzag Size"); o.ridgesPerSegment = propVal(p, "ADBE Vector Zigzag Detail");
        } else if (mn === MN.twist) {
            o.angle = propVal(p, "ADBE Vector Twist Angle");
        } else if (mn === MN.pb) {
            o.amount = propVal(p, "ADBE Vector PuckerBloat Amount");
        }
        return o;
    }
    /** Active dash values of a stroke ([dash, gap, ...]) or null. Unused dash slots exist as placeholders that cannot take expressions. */
    function dashesOf(stroke) {
        var d = stroke.property("ADBE Vector Stroke Dashes"), out = [];
        for (var i = 1; i <= d.numProperties; i++) {
            var q = d.property(i);
            if (q.matchName !== "ADBE Vector Stroke Offset" && q.canSetExpression) { out.push(R(q.value, 3)); }
        }
        return out.length ? out : null;
    }
    function describeContents(contents, depth, detail) {
        var out = [];
        for (var i = 1; i <= contents.numProperties; i++) { out.push(describeItem(contents.property(i), depth, detail)); }
        return out;
    }

    /* ---------------------------------------------------------------- modifiers */
    function setIf(group, mn, v, conv) {
        if (v === undefined || v === null) { return; }
        setP(group, mn, conv ? conv(v) : Number(v));
    }
    var MOD_TYPES = { trimpaths: "trim", trim: "trim", repeater: "repeater", offsetpaths: "offset", offset: "offset",
        roundcorners: "rc", mergepaths: "merge", merge: "merge", wigglepaths: "roughen", roughen: "roughen",
        zigzag: "zigzag", twist: "twist", puckerbloat: "pb", pucker: "pb", bloat: "pb" };
    function addModifier(contents, a) {
        var key = MOD_TYPES[AEMCP.u.norm(a.type || "")];
        if (!key) { AEMCP.fail("Unknown modifier type '" + a.type + "'. Valid: trim_paths, repeater, offset_paths, round_corners, merge_paths, wiggle_paths, zig_zag, twist, pucker_bloat."); }
        var m = contents.addProperty(MN[key]);
        if (a.name) { m.name = String(a.name); }
        var v2 = function (x) { return vec2(x, null, "vector value"); };
        if (key === "trim") {
            setIf(m, "ADBE Vector Trim Start", a.start); setIf(m, "ADBE Vector Trim End", a.end); setIf(m, "ADBE Vector Trim Offset", a.offset);
            setIf(m, "ADBE Vector Trim Type", a.trimMultiple, function (x) { return pick(TRIMMULTI, x, "trimMultiple"); });
        } else if (key === "repeater") {
            setIf(m, "ADBE Vector Repeater Copies", a.copies); setIf(m, "ADBE Vector Repeater Offset", a.offset);
            setIf(m, "ADBE Vector Repeater Order", a.composite, function (x) { return pick(REPCOMP, x, "composite"); });
            var rt = m.property("ADBE Vector Repeater Transform");
            setIf(rt, "ADBE Vector Repeater Anchor", a.anchorPoint, v2); setIf(rt, "ADBE Vector Repeater Position", a.position, v2);
            setIf(rt, "ADBE Vector Repeater Scale", a.scale, v2); setIf(rt, "ADBE Vector Repeater Rotation", a.rotation);
            setIf(rt, "ADBE Vector Repeater Opacity 1", a.startOpacity); setIf(rt, "ADBE Vector Repeater Opacity 2", a.endOpacity);
        } else if (key === "offset") {
            setIf(m, "ADBE Vector Offset Amount", a.amount);
            setIf(m, "ADBE Vector Offset Line Join", a.lineJoin, function (x) { return pick(LINEJOIN, x, "lineJoin"); });
            setIf(m, "ADBE Vector Offset Miter Limit", a.miterLimit); setIf(m, "ADBE Vector Offset Copies", a.copies);
            setIf(m, "ADBE Vector Offset Copy Offset", a.copyOffset);
        } else if (key === "rc") {
            setIf(m, "ADBE Vector RoundCorner Radius", a.radius);
        } else if (key === "merge") {
            setIf(m, "ADBE Vector Merge Type", a.mode, function (x) { return pick(MERGEMODE, x, "merge mode"); });
        } else if (key === "roughen") {
            setIf(m, "ADBE Vector Roughen Size", a.size); setIf(m, "ADBE Vector Roughen Detail", a.detail);
            setIf(m, "ADBE Vector Roughen Points", a.points, function (x) { return pick(POINTTYPE, x, "points"); });
            setIf(m, "ADBE Vector Temporal Freq", a.wigglesPerSecond); setIf(m, "ADBE Vector Correlation", a.correlation);
            setIf(m, "ADBE Vector Temporal Phase", a.temporalPhase); setIf(m, "ADBE Vector Spatial Phase", a.spatialPhase);
            setIf(m, "ADBE Vector Random Seed", a.randomSeed);
        } else if (key === "zigzag") {
            setIf(m, "ADBE Vector Zigzag Size", a.size); setIf(m, "ADBE Vector Zigzag Detail", has(a, "ridgesPerSegment") ? a.ridgesPerSegment : a.detail);
            setIf(m, "ADBE Vector Zigzag Points", a.points, function (x) { return pick(POINTTYPE, x, "points"); });
        } else if (key === "twist") {
            setIf(m, "ADBE Vector Twist Angle", a.angle); setIf(m, "ADBE Vector Twist Center", a.center, v2);
        } else if (key === "pb") {
            setIf(m, "ADBE Vector PuckerBloat Amount", a.amount);
        }
        if (a.properties) {
            for (var k in a.properties) {
                if (!a.properties.hasOwnProperty(k)) { continue; }
                var p = AEMCP.getProp(m, k);
                p.setValue(AEMCP.fromJSONValue(p, a.properties[k]));
            }
        }
        return m;
    }

    /* ================================================================ shape layer tools */
    AEMCP.register("create_shape_layer", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var L = comp.layers.addShape();
        if (args.name) { L.name = String(args.name); }
        if (has(args, "position")) {
            var pos = args.position, pp = L.property("ADBE Transform Group").property("ADBE Position");
            pp.setValue(AEMCP.fromJSONValue(pp, pos));
        }
        var shapes = args.shapes || [], made = [];
        for (var i = 0; i < shapes.length; i++) {
            made.push(buildShapeGroup(L.property(MN.root), shapes[i]));
        }
        return { layer: AEMCP.describeLayer(L), shapes: made };
    });

    AEMCP.register("add_shape", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var r = buildShapeGroup(tgt.contents, args);
        r.layer = briefLayer(L);
        return r;
    });

    AEMCP.register("add_shape_group", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var g = tgt.contents.addProperty(MN.group);
        g.name = uniqueName(tgt.contents, String(args.name || "Group"));
        var tg = g.property(MN.xform);
        if (has(args, "position")) { setP(tg, "ADBE Vector Position", vec2(args.position, null, "position")); }
        if (has(args, "anchorPoint")) { setP(tg, "ADBE Vector Anchor", vec2(args.anchorPoint, null, "anchorPoint")); }
        if (has(args, "scale")) { setP(tg, "ADBE Vector Scale", vec2(args.scale, null, "scale")); }
        if (has(args, "rotation")) { setP(tg, "ADBE Vector Rotation", Number(args.rotation)); }
        if (has(args, "opacity")) { setP(tg, "ADBE Vector Group Opacity", Number(args.opacity)); }
        var r = itemRef(g);
        r.layer = briefLayer(L);
        return r;
    });

    AEMCP.register("add_fill", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var f = applyFill(tgt.contents, args);
        return { item: itemRef(f), color: AEMCP.hex(f.property("ADBE Vector Fill Color").value), layer: briefLayer(L) };
    });

    AEMCP.register("add_stroke", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var s = applyStroke(tgt.contents, args);
        var o = { item: itemRef(s), color: AEMCP.hex(s.property("ADBE Vector Stroke Color").value), width: propVal(s, "ADBE Vector Stroke Width"), layer: briefLayer(L) };
        return o;
    });

    AEMCP.register("add_gradient_fill", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var g = applyGradient(tgt.contents, args, !!args.asStroke);
        var o = { item: itemRef(g), gradientType: propVal(g, "ADBE Vector Grad Type") === 2 ? "radial" : "linear",
            startPoint: propVal(g, "ADBE Vector Grad Start Pt"), endPoint: propVal(g, "ADBE Vector Grad End Pt"), colorsApplied: false, layer: briefLayer(L) };
        if (args.colors) {
            o.note = "Gradient color stops cannot be set by ExtendScript in this After Effects version (the 'Colors' property is NO_VALUE and rejects setValue and expressions). " +
                "Type, start/end points and opacity were applied; the gradient keeps AE's default white-to-black ramp. Set the colors in the AE UI (Edit Gradient), " +
                "or use a solid add_fill / a Gradient Ramp effect instead.";
        }
        return o;
    });

    AEMCP.register("add_shape_modifier", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        var m = addModifier(tgt.contents, args);
        var o = describeItem(m, 0, false);
        o.item = itemRef(m);
        o.layer = briefLayer(L);
        return o;
    });

    AEMCP.register("list_shape_contents", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath);
        return { layer: briefLayer(L), groupPath: tgt.path, items: describeContents(tgt.contents, num(args.depth, 20), !!args.detail) };
    }, { undo: false });

    function findPathProp(L, args) {
        var tgt = resolveContents(L, args.groupPath), item = null, i, c;
        if (has(args, "pathName")) {
            item = findChild(tgt.contents, args.pathName, false);
            if (!item) { AEMCP.fail("No item '" + args.pathName + "' in '" + (tgt.path || "Contents") + "'. Items: " + childNames(tgt.contents).join(", ")); }
        } else {
            for (i = 1; i <= tgt.contents.numProperties; i++) {
                c = tgt.contents.property(i);
                if (c.matchName === MN.path) { item = c; break; }
            }
            if (!item) {
                var parametric = null;
                for (i = 1; i <= tgt.contents.numProperties; i++) {
                    c = tgt.contents.property(i);
                    if (c.matchName === MN.rect || c.matchName === MN.ellipse || c.matchName === MN.star) { parametric = c; break; }
                }
                AEMCP.fail("No free-form Path in '" + (tgt.path || "Contents") + "'" + (parametric ? " ('" + parametric.name + "' is a parametric " + TYPE_BY_MN[parametric.matchName] +
                    "; edit its Size/Radius instead, or add a path shape with add_shape type 'path')" : "") + ". Items: " + childNames(tgt.contents).join(", "));
            }
        }
        if (item.matchName !== MN.path) { AEMCP.fail("'" + item.name + "' is a " + (TYPE_BY_MN[item.matchName] || item.matchName) + ", not a free-form path."); }
        return item;
    }

    AEMCP.register("set_shape_path", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var item = findPathProp(L, args);
        var sp = item.property("ADBE Vector Shape");
        var g = pathGeom(args), s = geomToShape(g);
        if (has(args, "time")) { sp.setValueAtTime(AEMCP.time(comp, args.time), s); }
        else if (sp.numKeys > 0) { sp.setValueAtTime(comp.time, s); }
        else { sp.setValue(s); }
        return { item: itemRef(item), vertexCount: g.v.length, closed: g.closed, numKeys: sp.numKeys, layer: briefLayer(L) };
    });

    /* ---------------------------------------------------------------- draw on */
    AEMCP.register("draw_on_animation", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var tgt = resolveContents(L, args.groupPath), trim = null, i;
        if (!args.newTrim) {
            for (i = 1; i <= tgt.contents.numProperties; i++) {
                if (tgt.contents.property(i).matchName === MN.trim) { trim = tgt.contents.property(i); break; }
            }
        }
        if (!trim) { trim = tgt.contents.addProperty(MN.trim); }
        var which = String(args.property || "end").toLowerCase();
        if (which !== "end" && which !== "start") { AEMCP.fail("'property' must be 'end' or 'start'."); }
        var p = trim.property(which === "end" ? "ADBE Vector Trim End" : "ADBE Vector Trim Start");
        var t0 = has(args, "startTime") ? AEMCP.time(comp, args.startTime) : L.inPoint;
        var dur = has(args, "duration") ? AEMCP.time(comp, args.duration) : 1;
        if (!(dur > 0)) { AEMCP.fail("'duration' must be > 0."); }
        var from = num(args.from, 0), to = num(args.to, 100);
        if (args.reverse) { var tmp = from; from = to; to = tmp; }
        while (p.numKeys > 0) { p.removeKey(1); }
        var k1 = p.addKey(t0), k2;
        p.setValueAtKey(k1, from);
        k2 = p.addKey(t0 + dur);
        p.setValueAtKey(k2, to);
        var ease = String(args.ease || "easy_ease").toLowerCase(), infl = num(args.influence, 33.333);
        var lin = KeyframeInterpolationType.LINEAR, bez = KeyframeInterpolationType.BEZIER;
        var keys = [1, 2];
        for (i = 0; i < keys.length; i++) {
            var k = keys[i], easeThis = ease === "easy_ease" || (ease === "easy_ease_out" && k === 1) || (ease === "easy_ease_in" && k === 2);
            if (ease === "linear") { p.setInterpolationTypeAtKey(k, lin, lin); continue; }
            if (ease !== "easy_ease" && ease !== "easy_ease_in" && ease !== "easy_ease_out") {
                AEMCP.fail("Unknown ease '" + args.ease + "'. Valid: linear, easy_ease, easy_ease_in, easy_ease_out.");
            }
            if (easeThis) {
                p.setInterpolationTypeAtKey(k, bez, bez);
                p.setTemporalEaseAtKey(k, [new KeyframeEase(0, infl)], [new KeyframeEase(0, infl)]);
            } else {
                p.setInterpolationTypeAtKey(k, k === 1 ? bez : lin, k === 1 ? lin : bez);
            }
        }
        return { trim: itemRef(trim), property: which, from: from, to: to, startTime: R(t0, 4), endTime: R(t0 + dur, 4), ease: ease, layer: briefLayer(L) };
    });

    AEMCP.register("delete_shape_content", function (args) {
        var comp = AEMCP.getComp(args.comp), L = shapeLayer(comp, args.layer);
        var segs = segsOf(args.path || "");
        if (!segs.length) { AEMCP.fail("'path' is required, e.g. 'Rect 1' or 'Logo/Fill 1'."); }
        var parentSegs = segs.slice(0, segs.length - 1);
        var tgt = resolveContents(L, parentSegs.length ? parentSegs : "");
        var item = findChild(tgt.contents, segs[segs.length - 1], false);
        if (!item) { AEMCP.fail("No item '" + segs[segs.length - 1] + "' in '" + (tgt.path || "Contents") + "'. Items: " + childNames(tgt.contents).join(", ")); }
        var removed = { name: item.name, type: TYPE_BY_MN[item.matchName] || item.matchName };
        item.remove();
        var tgt2 = resolveContents(L, parentSegs.length ? parentSegs : "");
        return { removed: removed, groupPath: tgt2.path, remaining: childNames(tgt2.contents), layer: briefLayer(L) };
    });

    /* ================================================================ SVG import */
    var SVG_COLORS = { black: "#000000", white: "#FFFFFF", red: "#FF0000", green: "#008000", lime: "#00FF00", blue: "#0000FF",
        yellow: "#FFFF00", cyan: "#00FFFF", aqua: "#00FFFF", magenta: "#FF00FF", fuchsia: "#FF00FF", gray: "#808080", grey: "#808080",
        orange: "#FFA500", purple: "#800080", pink: "#FFC0CB", brown: "#A52A2A", navy: "#000080", teal: "#008080",
        silver: "#C0C0C0", maroon: "#800000", olive: "#808000" };

    /** Parse an SVG path 'd' string -> array of subpaths {v, it, ot, closed}. Arcs are converted to cubic beziers. */
    function parsePathData(d) {
        var s = String(d), i = 0, n = s.length, subs = [], cur = null;
        var cx = 0, cy = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = "", cmd = null;
        function isDigit(ch) { return ch >= "0" && ch <= "9"; }
        function skipSep() {
            while (i < n) {
                var ch = s.charAt(i);
                if (ch === " " || ch === "," || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") { i++; } else { break; }
            }
        }
        function readNum() {
            skipSep();
            var st = i, digits = 0;
            if (s.charAt(i) === "+" || s.charAt(i) === "-") { i++; }
            while (i < n && isDigit(s.charAt(i))) { i++; digits++; }
            if (s.charAt(i) === ".") { i++; while (i < n && isDigit(s.charAt(i))) { i++; digits++; } }
            if (!digits) { i = st; return null; }
            if (s.charAt(i) === "e" || s.charAt(i) === "E") {
                var save = i, ed = 0;
                i++;
                if (s.charAt(i) === "+" || s.charAt(i) === "-") { i++; }
                while (i < n && isDigit(s.charAt(i))) { i++; ed++; }
                if (!ed) { i = save; }
            }
            return Number(s.substring(st, i));
        }
        function need() {
            var v = readNum();
            if (v === null) { AEMCP.fail("SVG path: expected a number for '" + cmd + "' at character " + i + " (near '" + s.substr(Math.max(0, i - 10), 24) + "')."); }
            return v;
        }
        function readFlag() {
            skipSep();
            var ch = s.charAt(i);
            if (ch === "0" || ch === "1") { i++; return ch === "1"; }
            AEMCP.fail("SVG path: expected arc flag 0 or 1 at character " + i + ".");
        }
        function flush() { if (cur && cur.v.length >= 2) { subs.push(cur); } cur = null; }
        function startSub(x, y) { flush(); cur = { v: [[x, y]], it: [[0, 0]], ot: [[0, 0]], closed: false }; sx = x; sy = y; cx = x; cy = y; }
        function ensure() { if (!cur) { startSub(cx, cy); } }
        function lineTo(x, y) { ensure(); cur.v.push([x, y]); cur.it.push([0, 0]); cur.ot.push([0, 0]); cx = x; cy = y; }
        function cubicTo(x1, y1, x2, y2, x, y) {
            ensure();
            var k = cur.v.length - 1;
            cur.ot[k] = [x1 - cx, y1 - cy];
            cur.v.push([x, y]); cur.it.push([x2 - x, y2 - y]); cur.ot.push([0, 0]);
            cx = x; cy = y;
        }
        function closePath() {
            if (cur) {
                var k = cur.v.length - 1;
                if (k > 0 && Math.abs(cur.v[k][0] - cur.v[0][0]) < 1e-6 && Math.abs(cur.v[k][1] - cur.v[0][1]) < 1e-6) {
                    cur.it[0] = cur.it[k]; cur.v.pop(); cur.it.pop(); cur.ot.pop();
                }
                cur.closed = true;
                if (cur.v.length >= 2) { subs.push(cur); }
                cur = null;
            }
            cx = sx; cy = sy;
        }
        function arcTo(rx, ry, phi, fa, fs, x, y) {
            var x1 = cx, y1 = cy;
            if (x1 === x && y1 === y) { return; }
            rx = Math.abs(rx); ry = Math.abs(ry);
            if (rx === 0 || ry === 0) { lineTo(x, y); return; }
            var rad = phi * Math.PI / 180, cosP = Math.cos(rad), sinP = Math.sin(rad);
            var dx = (x1 - x) / 2, dy = (y1 - y) / 2;
            var x1p = cosP * dx + sinP * dy, y1p = -sinP * dx + cosP * dy;
            var lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
            if (lam > 1) { var sl = Math.sqrt(lam); rx *= sl; ry *= sl; }
            var rx2 = rx * rx, ry2 = ry * ry;
            var nu = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p, de = rx2 * y1p * y1p + ry2 * x1p * x1p;
            var coef = de === 0 ? 0 : Math.sqrt(Math.max(0, nu / de));
            if (fa === fs) { coef = -coef; }
            var cxp = coef * rx * y1p / ry, cyp = -coef * ry * x1p / rx;
            var ccx = cosP * cxp - sinP * cyp + (x1 + x) / 2, ccy = sinP * cxp + cosP * cyp + (y1 + y) / 2;
            function ang(ux, uy, vx, vy) { return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); }
            var ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry, vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
            var t1 = ang(1, 0, ux, uy), dt = ang(ux, uy, vx, vy);
            if (!fs && dt > 0) { dt -= 2 * Math.PI; } else if (fs && dt < 0) { dt += 2 * Math.PI; }
            var segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), dd = dt / segs, k = 4 / 3 * Math.tan(dd / 4);
            function mp(px, py) { return [ccx + rx * px * cosP - ry * py * sinP, ccy + rx * px * sinP + ry * py * cosP]; }
            for (var j = 0; j < segs; j++) {
                var a1 = t1 + j * dd, a2 = a1 + dd;
                var c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
                var p1 = mp(c1 - k * s1, s1 + k * c1), p2 = mp(c2 + k * s2, s2 - k * c2), p3 = mp(c2, s2);
                if (j === segs - 1) { p3 = [x, y]; }
                cubicTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
            }
        }
        while (true) {
            skipSep();
            if (i >= n) { break; }
            var ch = s.charAt(i), explicit = false;
            if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
                if (cmd === null && ch !== "M" && ch !== "m") { AEMCP.fail("SVG path must start with a moveto (M/m) command; got '" + ch + "'."); }
                cmd = ch; i++; explicit = true;
            }
            else if (cmd === null) { AEMCP.fail("SVG path must start with a moveto (M/m) command; got '" + ch + "'."); }
            else if (!/[0-9.+\-]/.test(ch)) { AEMCP.fail("SVG path: unexpected character '" + ch + "' at " + i + "."); }
            var C = cmd.toUpperCase(), rel = cmd !== C, ox = rel ? cx : 0, oy = rel ? cy : 0, x, y, x1, y1, x2, y2;
            if (C === "Z") {
                if (!explicit) { AEMCP.fail("SVG path: numbers after Z at character " + i + "."); }
                closePath(); prev = "Z"; continue;
            }
            if (C === "M") {
                x = need() + ox; y = need() + oy;
                startSub(x, y);
                cmd = rel ? "l" : "L";
                prev = "M"; continue;
            }
            if (C === "L") { x = need() + ox; y = need() + oy; lineTo(x, y); }
            else if (C === "H") { x = need() + ox; lineTo(x, cy); }
            else if (C === "V") { y = need() + (rel ? cy : 0); lineTo(cx, y); }
            else if (C === "C") {
                x1 = need() + ox; y1 = need() + oy; x2 = need() + ox; y2 = need() + oy; x = need() + ox; y = need() + oy;
                cubicTo(x1, y1, x2, y2, x, y); lcx = x2; lcy = y2;
            } else if (C === "S") {
                x2 = need() + ox; y2 = need() + oy; x = need() + ox; y = need() + oy;
                if (prev === "C" || prev === "S") { x1 = 2 * cx - lcx; y1 = 2 * cy - lcy; } else { x1 = cx; y1 = cy; }
                cubicTo(x1, y1, x2, y2, x, y); lcx = x2; lcy = y2;
            } else if (C === "Q" || C === "T") {
                var qx, qy, px0 = cx, py0 = cy;
                if (C === "Q") { qx = need() + ox; qy = need() + oy; }
                else if (prev === "Q" || prev === "T") { qx = 2 * cx - lqx; qy = 2 * cy - lqy; }
                else { qx = cx; qy = cy; }
                x = need() + ox; y = need() + oy;
                cubicTo(px0 + 2 / 3 * (qx - px0), py0 + 2 / 3 * (qy - py0), x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y);
                lqx = qx; lqy = qy;
            } else if (C === "A") {
                var arx = need(), ary = need(), rot = need(), fa = readFlag(), fs = readFlag();
                x = need() + ox; y = need() + oy;
                arcTo(arx, ary, rot, fa, fs, x, y);
            }
            prev = C;
        }
        flush();
        return subs;
    }

    /* 2D affine matrices [a,b,c,d,e,f]: x' = a*x + c*y + e, y' = b*x + d*y + f */
    function mMul(m, n) {
        return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
            m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
    }
    function parseTransform(str, warnings) {
        var m = [1, 0, 0, 1, 0, 0], re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, r;
        while ((r = re.exec(str)) !== null) {
            var nums = [], parts = AEMCP.u.trim(r[2]).split(/[\s,]+/);
            for (var i = 0; i < parts.length; i++) { if (parts[i] !== "") { nums.push(Number(parts[i])); } }
            var t = null, f = r[1];
            if (f === "matrix" && nums.length === 6) { t = nums; }
            else if (f === "translate") { t = [1, 0, 0, 1, nums[0] || 0, nums[1] || 0]; }
            else if (f === "scale") { t = [nums[0], 0, 0, nums.length > 1 ? nums[1] : nums[0], 0, 0]; }
            else if (f === "rotate") {
                var a = (nums[0] || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
                t = [co, si, -si, co, 0, 0];
                if (nums.length >= 3) { t = mMul(mMul([1, 0, 0, 1, nums[1], nums[2]], t), [1, 0, 0, 1, -nums[1], -nums[2]]); }
            } else if (f === "skewX") { t = [1, 0, Math.tan((nums[0] || 0) * Math.PI / 180), 1, 0, 0]; }
            else if (f === "skewY") { t = [1, Math.tan((nums[0] || 0) * Math.PI / 180), 0, 1, 0, 0]; }
            if (t) { m = mMul(m, t); } else { warnings.push("Ignored transform '" + r[0] + "'."); }
        }
        return m;
    }
    function attrsOf(str) {
        var o = {}, re = /([A-Za-z_:][\w:.\-]*)\s*=\s*("([^"]*)"|'([^']*)')/g, r;
        while ((r = re.exec(str)) !== null) { o[r[1].toLowerCase()] = r[3] !== undefined && r[3] !== "" ? r[3] : (r[4] !== undefined ? r[4] : ""); }
        if (o.style) {
            var decls = String(o.style).split(";");
            for (var i = 0; i < decls.length; i++) {
                var kv = decls[i].split(":");
                if (kv.length >= 2) { o[AEMCP.u.trim(kv[0]).toLowerCase()] = AEMCP.u.trim(kv.slice(1).join(":")); }
            }
        }
        return o;
    }
    function svgColor(v, currentColor) {
        if (v === undefined || v === null) { return undefined; }
        var s = AEMCP.u.trim(v).toLowerCase();
        if (s === "none" || s === "transparent") { return "none"; }
        if (s === "currentcolor") { return currentColor || "#FFFFFF"; }
        if (/^#[0-9a-f]{3}$/.test(s) || /^#[0-9a-f]{6}$/.test(s)) { return s; }
        var m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
        if (m) { return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255]; }
        if (SVG_COLORS[s]) { return SVG_COLORS[s]; }
        if (s.indexOf("url(") === 0) { return "#808080"; }
        return undefined;
    }
    var STYLE_KEYS = ["fill", "stroke", "stroke-width", "fill-rule", "stroke-linecap", "stroke-linejoin", "opacity", "fill-opacity", "stroke-opacity"];
    function inherit(parent, attrs, warnings) {
        var o = {}, i, k;
        for (k in parent) { if (parent.hasOwnProperty(k)) { o[k] = parent[k]; } }
        for (i = 0; i < STYLE_KEYS.length; i++) { if (attrs[STYLE_KEYS[i]] !== undefined) { o[STYLE_KEYS[i]] = attrs[STYLE_KEYS[i]]; } }
        if (attrs.transform) { o.matrix = mMul(parent.matrix, parseTransform(attrs.transform, warnings)); }
        return o;
    }
    function nums(str) {
        var out = [], parts = AEMCP.u.trim(String(str || "")).split(/[\s,]+/);
        for (var i = 0; i < parts.length; i++) { if (parts[i] !== "") { out.push(Number(parts[i])); } }
        return out;
    }
    function a2n(attrs, k) { return num(String(attrs[k] === undefined ? "" : attrs[k]).replace(/px$/, ""), 0); }
    function elementSubpaths(tag, at) {
        if (tag === "path") { return parsePathData(at.d || ""); }
        if (tag === "rect") {
            var w = a2n(at, "width"), h = a2n(at, "height"), rx = at.rx !== undefined ? a2n(at, "rx") : undefined, ry = at.ry !== undefined ? a2n(at, "ry") : undefined;
            if (rx === undefined) { rx = ry; }
            if (ry === undefined) { ry = rx; }
            return [rectGeom(a2n(at, "x") + w / 2, a2n(at, "y") + h / 2, w, h, rx || 0, ry || 0)];
        }
        if (tag === "circle") { var r = a2n(at, "r"); return [ellipseGeom(a2n(at, "cx"), a2n(at, "cy"), 2 * r, 2 * r)]; }
        if (tag === "ellipse") { return [ellipseGeom(a2n(at, "cx"), a2n(at, "cy"), 2 * a2n(at, "rx"), 2 * a2n(at, "ry"))]; }
        if (tag === "line") {
            return [{ v: [[a2n(at, "x1"), a2n(at, "y1")], [a2n(at, "x2"), a2n(at, "y2")]], it: zeros(2), ot: zeros(2), closed: false }];
        }
        if (tag === "polygon" || tag === "polyline") {
            var p = nums(at.points), v = [];
            for (var i = 0; i + 1 < p.length; i += 2) { v.push([p[i], p[i + 1]]); }
            return [{ v: v, it: zeros(v.length), ot: zeros(v.length), closed: tag === "polygon" }];
        }
        return [];
    }
    /** -> [{ tag, id, subpaths, style }] */
    function parseSvg(svg, warnings) {
        var src = String(svg);
        if (!/<\s*[A-Za-z]/.test(src)) {
            return [{ tag: "path", id: null, subpaths: parsePathData(src), style: { matrix: [1, 0, 0, 1, 0, 0] }, raw: true }];
        }
        src = src.replace(/<!--[\s\S]*?-->/g, "");
        var tagRe = /<\s*(\/?)\s*([A-Za-z][\w:\-]*)([^>]*)>/g, m, out = [], skip = 0;
        var stack = [{ matrix: [1, 0, 0, 1, 0, 0] }];
        var SKIP = { defs: 1, clippath: 1, mask: 1, symbol: 1, pattern: 1, lineargradient: 1, radialgradient: 1, filter: 1, style: 1, marker: 1, title: 1, desc: 1, metadata: 1 };
        var SHAPES = { path: 1, rect: 1, circle: 1, ellipse: 1, polygon: 1, polyline: 1, line: 1 };
        var counts = {};
        while ((m = tagRe.exec(src)) !== null) {
            var closing = m[1] === "/", tag = m[2].toLowerCase(), attrStr = m[3], self = /\/\s*$/.test(attrStr);
            if (SKIP[tag]) { if (closing) { skip = Math.max(0, skip - 1); } else if (!self) { skip++; } continue; }
            if (skip > 0) { continue; }
            if (tag === "svg" || tag === "g" || tag === "a") {
                if (closing) { if (stack.length > 1) { stack.pop(); } }
                else if (!self) { stack.push(inherit(stack[stack.length - 1], attrsOf(attrStr), warnings)); }
                continue;
            }
            if (tag === "use" || tag === "text" || tag === "image") { if (!closing) { warnings.push("<" + tag + "> elements are not imported."); } continue; }
            if (!SHAPES[tag] || closing) { continue; }
            var at = attrsOf(attrStr), st = inherit(stack[stack.length - 1], at, warnings);
            counts[tag] = (counts[tag] || 0) + 1;
            out.push({ tag: tag, id: at.id || null, subpaths: elementSubpaths(tag, at), style: st, n: counts[tag] });
        }
        return out;
    }
    function xformGeom(g, mtx, sc, off) {
        var v = [], it = [], ot = [];
        function lin(p) { return [(mtx[0] * p[0] + mtx[2] * p[1]) * sc[0], (mtx[1] * p[0] + mtx[3] * p[1]) * sc[1]]; }
        for (var i = 0; i < g.v.length; i++) {
            var p = g.v[i];
            v.push([(mtx[0] * p[0] + mtx[2] * p[1] + mtx[4]) * sc[0] - off[0], (mtx[1] * p[0] + mtx[3] * p[1] + mtx[5]) * sc[1] - off[1]]);
            it.push(lin(g.it[i])); ot.push(lin(g.ot[i]));
        }
        return { v: v, it: it, ot: ot, closed: g.closed };
    }

    AEMCP.register("create_shape_from_svg", function (args) {
        var comp = AEMCP.getComp(args.comp), warnings = [], L, created = false;
        if (!args.svg) { AEMCP.fail("'svg' is required: a path 'd' string or an <svg> snippet."); }
        var els = parseSvg(args.svg, warnings), i, j, k;
        var total = 0;
        for (i = 0; i < els.length; i++) { total += els[i].subpaths.length; }
        if (!total) { AEMCP.fail("No drawable geometry found in the SVG (supported: <path d>, <rect>, <circle>, <ellipse>, <polygon>, <polyline>, <line>)."); }
        // bbox in transformed (unscaled) coordinates
        var minX = 1e12, minY = 1e12, maxX = -1e12, maxY = -1e12;
        for (i = 0; i < els.length; i++) {
            var mt = els[i].style.matrix;
            for (j = 0; j < els[i].subpaths.length; j++) {
                var sv = els[i].subpaths[j].v;
                for (k = 0; k < sv.length; k++) {
                    var x = mt[0] * sv[k][0] + mt[2] * sv[k][1] + mt[4], y = mt[1] * sv[k][0] + mt[3] * sv[k][1] + mt[5];
                    if (x < minX) { minX = x; } if (x > maxX) { maxX = x; } if (y < minY) { minY = y; } if (y > maxY) { maxY = y; }
                }
            }
        }
        var sc = vec2(args.scale, [1, 1], "scale");
        if (has(args, "fitSize")) {
            var bw = maxX - minX, bh = maxY - minY, longest = Math.max(bw, bh);
            if (longest > 0) { var f = Number(args.fitSize) / longest; sc = [f, f]; }
        }
        var center = args.center !== false;
        var off = center ? [(minX + maxX) / 2 * sc[0], (minY + maxY) / 2 * sc[1]] : [0, 0];
        if (has(args, "layer")) {
            L = shapeLayer(comp, args.layer);
        } else {
            L = comp.layers.addShape();
            L.name = String(args.name || "SVG Shape");
            created = true;
            if (!center) { L.property("ADBE Transform Group").property("ADBE Position").setValue([0, 0]); }
        }
        var tgt = resolveContents(L, args.groupPath), contents = tgt.contents;
        var outer = null, outerIdx = 0, holder = contents;
        var multi = els.length > 1;
        if (multi) {
            outer = contents.addProperty(MN.group);
            outer.name = uniqueName(contents, String(args.groupName || "SVG"));
            outerIdx = outer.propertyIndex;
            if (has(args, "position")) { setP(outer.property(MN.xform), "ADBE Vector Position", vec2(args.position, null, "position")); }
        }
        var made = [], vcount = 0, raw = els.length === 1 && els[0].raw;
        for (i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el.subpaths.length) { continue; }
            holder = multi ? contents.property(outerIdx).property(MN.contents) : contents;
            var base = multi ? (el.id || (el.tag + " " + el.n)) : String(args.groupName || el.id || "SVG");
            var g = holder.addProperty(MN.group);
            g.name = uniqueName(holder, base);
            var gi = g.propertyIndex;
            var gc = g.property(MN.contents);
            for (j = 0; j < el.subpaths.length; j++) {
                var geo = xformGeom(el.subpaths[j], el.style.matrix, sc, off);
                vcount += geo.v.length;
                var pp = gc.addProperty(MN.path);
                pp.property("ADBE Vector Shape").setValue(geomToShape(geo));
            }
            // colors: explicit args win; else SVG attributes (raw path data defaults to white fill)
            var st = el.style, fillC, strokeC;
            if (has(args, "fill")) { fillC = isNone(args.fill) ? "none" : args.fill; }
            else if (raw) { fillC = has(args, "stroke") ? "none" : "#FFFFFF"; }
            else { fillC = svgColor(st.fill, args.currentColor); if (fillC === undefined) { fillC = st.fill !== undefined ? "#808080" : "#000000"; } }
            if (has(args, "stroke")) { strokeC = isNone(args.stroke) ? "none" : args.stroke; }
            else if (raw) { strokeC = "none"; }
            else { strokeC = svgColor(st.stroke, args.currentColor); if (strokeC === undefined) { strokeC = "none"; } }
            var holderNow = multi ? contents.property(outerIdx).property(MN.contents) : contents;
            var gcNow = holderNow.property(gi).property(MN.contents);
            if (strokeC !== "none") {
                var sw = has(args, "strokeWidth") ? Number(args.strokeWidth) : (st["stroke-width"] !== undefined ? num(String(st["stroke-width"]).replace(/px$/, ""), 1) * Math.abs(sc[0]) : 1 * Math.abs(sc[0]));
                var so = { color: strokeC, width: sw };
                if (st["stroke-linecap"] && LINECAP[AEMCP.u.norm(st["stroke-linecap"])]) { so.lineCap = st["stroke-linecap"]; }
                if (st["stroke-linejoin"] && LINEJOIN[AEMCP.u.norm(st["stroke-linejoin"])]) { so.lineJoin = st["stroke-linejoin"]; }
                if (st["stroke-opacity"] !== undefined) { so.opacity = num(st["stroke-opacity"], 1) * 100; }
                applyStroke(gcNow, so);
            }
            if (fillC !== "none") {
                var fo = { color: fillC };
                if (st["fill-rule"] === "evenodd" || args.fillRule) { fo.fillRule = args.fillRule || "evenodd"; }
                if (st["fill-opacity"] !== undefined) { fo.opacity = num(st["fill-opacity"], 1) * 100; }
                applyFill(holderNow.property(gi).property(MN.contents), fo);
            }
            g = holderNow.property(gi);
            if (st.opacity !== undefined) { setP(g.property(MN.xform), "ADBE Vector Group Opacity", num(st.opacity, 1) * 100); }
            if (!multi && has(args, "position")) { setP(g.property(MN.xform), "ADBE Vector Position", vec2(args.position, null, "position")); }
            made.push({ groupPath: groupPathOf(g), paths: el.subpaths.length, fill: fillC === "none" ? null : (typeof fillC === "string" ? fillC : AEMCP.hex(fillC)),
                stroke: strokeC === "none" ? null : (typeof strokeC === "string" ? strokeC : AEMCP.hex(strokeC)) });
        }
        var res = { layer: created ? AEMCP.describeLayer(L) : briefLayer(L), created: created, groupPath: multi ? groupPathOf(contents.property(outerIdx)) : (made.length ? made[0].groupPath : ""),
            elements: made.length, paths: total, vertices: vcount,
            sourceBounds: { left: R(minX, 3), top: R(minY, 3), width: R(maxX - minX, 3), height: R(maxY - minY, 3) },
            scale: [R(sc[0], 5), R(sc[1], 5)], centered: center, groups: made.length > 30 ? made.slice(0, 30) : made };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });

    /* ================================================================ masks */
    function maskParade(L) {
        var mp = null;
        try { mp = L.property(MN.masks); } catch (e) { mp = null; }
        if (!mp) { AEMCP.fail("Layer '" + L.name + "' (" + AEMCP.layerType(L) + ") cannot have masks."); }
        return mp;
    }
    function getMask(L, ref) {
        var mp = maskParade(L), i, names = [];
        if (!mp.numProperties) { AEMCP.fail("Layer '" + L.name + "' has no masks."); }
        if (ref === undefined || ref === null || ref === "") { AEMCP.fail("'mask' is required (1-based index or name)."); }
        if (typeof ref === "object") { ref = ref.index !== undefined ? Number(ref.index) : ref.name; }
        if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
            var idx = Number(ref);
            if (idx >= 1 && idx <= mp.numProperties) { return mp.property(idx); }
        }
        for (i = 1; i <= mp.numProperties; i++) { if (mp.property(i).name === String(ref)) { return mp.property(i); } }
        for (i = 1; i <= mp.numProperties; i++) {
            names.push(mp.property(i).name);
            if (mp.property(i).name.toLowerCase() === String(ref).toLowerCase()) { return mp.property(i); }
        }
        AEMCP.fail("No mask '" + ref + "' on layer '" + L.name + "'. Masks: " + names.join(", "));
    }
    function describeMask(m, detail) {
        var sp = m.property("ADBE Mask Shape"), sh = sp.value;
        var o = { index: m.propertyIndex, name: m.name, mode: AEMCP.enumName(MaskMode, m.maskMode), inverted: m.inverted,
            feather: roundArr(m.property("ADBE Mask Feather").value), opacity: R(m.property("ADBE Mask Opacity").value, 3),
            expansion: R(m.property("ADBE Mask Offset").value, 3), vertexCount: sh.vertices.length, closed: sh.closed,
            locked: m.locked, color: AEMCP.hex(m.color) };
        try { o.motionBlur = AEMCP.enumName(MaskMotionBlur, m.maskMotionBlur); } catch (e1) {}
        try { o.featherFalloff = m.maskFeatherFalloff === MaskFeatherFalloff.FFO_LINEAR ? "linear" : "smooth"; } catch (e2) {}
        try { o.rotoBezier = m.rotoBezier; } catch (e3) {}
        if (sp.numKeys) { o.pathKeys = sp.numKeys; }
        if (detail) { o.path = AEMCP.toJSONValue(sh); }
        return o;
    }
    function layerSize(L, comp) {
        var w = comp.width, h = comp.height;
        try { if (L.width && L.height) { w = L.width; h = L.height; } } catch (e) {}
        if (L instanceof ShapeLayer || L instanceof TextLayer) {
            try {
                var r = L.sourceRectAtTime(comp.time, false);
                if (r.width > 0 && r.height > 0) { return { l: r.left, t: r.top, w: r.width, h: r.height }; }
            } catch (e2) {}
        }
        return { l: 0, t: 0, w: w, h: h };
    }
    /** Mask geometry (layer space). Defaults: whole layer bounds. */
    function maskGeom(L, comp, a) {
        var t = String(a.type || (a.vertices ? "path" : "rect")).toLowerCase();
        if (t === "path") { return pathGeom(a); }
        var b = layerSize(L, comp), cx, cy, w, h;
        if (a.bounds) {
            var bb = a.bounds;
            if (!AEMCP.u.isArray(bb) || bb.length !== 4) { AEMCP.fail("'bounds' must be [left, top, width, height] in layer pixels."); }
            w = Number(bb[2]); h = Number(bb[3]); cx = Number(bb[0]) + w / 2; cy = Number(bb[1]) + h / 2;
        } else {
            var sz = vec2(a.size, [b.w, b.h], "size"), ps = vec2(a.position, [b.l + b.w / 2, b.t + b.h / 2], "position");
            w = sz[0]; h = sz[1]; cx = ps[0]; cy = ps[1];
        }
        if (t === "rect" || t === "rectangle") { return rectGeom(cx, cy, w, h, num(a.roundness, 0)); }
        if (t === "ellipse" || t === "circle" || t === "oval") { return ellipseGeom(cx, cy, w, h); }
        AEMCP.fail("Unknown mask type '" + a.type + "'. Valid: rect, ellipse, path.");
    }
    function applyMaskProps(m, a, comp) {
        var at = has(a, "time") ? AEMCP.time(comp, a.time) : null;
        function sv(p, v) { if (at !== null) { p.setValueAtTime(at, v); } else if (p.numKeys > 0) { p.setValueAtTime(comp.time, v); } else { p.setValue(v); } }
        if (has(a, "newName")) { m.name = String(a.newName); }
        if (has(a, "mode")) { m.maskMode = AEMCP.enumValue(MaskMode, a.mode, "mask mode"); }
        if (has(a, "inverted")) { m.inverted = !!a.inverted; }
        if (has(a, "feather")) { sv(m.property("ADBE Mask Feather"), vec2(a.feather, null, "feather")); }
        if (has(a, "opacity")) { sv(m.property("ADBE Mask Opacity"), Number(a.opacity)); }
        if (has(a, "expansion")) { sv(m.property("ADBE Mask Offset"), Number(a.expansion)); }
        if (has(a, "color")) { m.color = AEMCP.color(a.color); }
        if (has(a, "motionBlur")) { m.maskMotionBlur = AEMCP.enumValue(MaskMotionBlur, a.motionBlur, "mask motion blur"); }
        if (has(a, "featherFalloff")) {
            try { m.maskFeatherFalloff = String(a.featherFalloff).toLowerCase() === "linear" ? MaskFeatherFalloff.FFO_LINEAR : MaskFeatherFalloff.FFO_SMOOTH; }
            catch (e) { AEMCP.fail("featherFalloff is not supported in this AE version: " + e.toString()); }
        }
        if (has(a, "rotoBezier")) { m.rotoBezier = !!a.rotoBezier; }
        if (has(a, "locked")) { m.locked = !!a.locked; }
    }

    AEMCP.register("add_mask", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        var mp = maskParade(L);
        var geo = maskGeom(L, comp, args);
        var m = mp.addProperty(MN.mask);
        m.property("ADBE Mask Shape").setValue(geomToShape(geo));
        if (args.name) { m.name = String(args.name); }
        var a = {};
        AEMCP.u.extend(a, args);
        delete a.time;
        delete a.newName;
        if (!has(a, "mode")) { a.mode = "add"; }
        applyMaskProps(m, a, comp);
        return { mask: describeMask(m, false), layer: briefLayer(L) };
    });

    AEMCP.register("list_masks", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), mp = maskParade(L), out = [];
        for (var i = 1; i <= mp.numProperties; i++) { out.push(describeMask(mp.property(i), !!args.detail)); }
        return { layer: briefLayer(L), count: out.length, masks: out };
    }, { undo: false });

    AEMCP.register("set_mask_properties", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        var m = getMask(L, args.mask);
        applyMaskProps(m, args, comp);
        return { mask: describeMask(m, false), layer: briefLayer(L) };
    });

    AEMCP.register("set_mask_path", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        var m = getMask(L, args.mask), sp = m.property("ADBE Mask Shape");
        var s = geomToShape(maskGeom(L, comp, args));
        if (has(args, "time")) { sp.setValueAtTime(AEMCP.time(comp, args.time), s); }
        else if (sp.numKeys > 0) { sp.setValueAtTime(comp.time, s); }
        else { sp.setValue(s); }
        return { mask: describeMask(m, !!args.detail), layer: briefLayer(L) };
    });

    AEMCP.register("delete_mask", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), mp = maskParade(L), removed = [], i;
        if (args.all) {
            for (i = mp.numProperties; i >= 1; i--) { removed.push(mp.property(i).name); mp.property(i).remove(); }
        } else {
            var refs = AEMCP.u.isArray(args.mask) ? args.mask : [args.mask], targets = [];
            for (i = 0; i < refs.length; i++) { targets.push(getMask(L, refs[i]).propertyIndex); }
            targets.sort(function (a, b) { return b - a; });
            for (i = 0; i < targets.length; i++) {
                if (i > 0 && targets[i] === targets[i - 1]) { continue; }
                removed.push(mp.property(targets[i]).name);
                mp.property(targets[i]).remove();
            }
        }
        var mp2 = maskParade(L), left = [];
        for (i = 1; i <= mp2.numProperties; i++) { left.push(mp2.property(i).name); }
        return { removed: removed, remaining: left, layer: briefLayer(L) };
    });

    AEMCP.register("convert_mask_to_shape", function (args) {
        var comp = AEMCP.getComp(args.comp), src = AEMCP.getLayer(comp, args.layer), mp = maskParade(src), i, k;
        if (!mp.numProperties) { AEMCP.fail("Layer '" + src.name + "' has no masks."); }
        var idxs = [];
        if (args.masks === undefined || args.masks === null || args.masks === "all") {
            for (i = 1; i <= mp.numProperties; i++) { idxs.push(i); }
        } else {
            var refs = AEMCP.u.isArray(args.masks) ? args.masks : [args.masks];
            for (i = 0; i < refs.length; i++) { idxs.push(getMask(src, refs[i]).propertyIndex); }
        }
        // snapshot mask data before creating the new layer (indexes shift)
        var data = [], warnings = [];
        for (i = 0; i < idxs.length; i++) {
            var m = mp.property(idxs[i]), sp = m.property("ADBE Mask Shape"), keys = [];
            for (k = 1; k <= sp.numKeys; k++) { keys.push({ t: sp.keyTime(k), v: sp.keyValue(k) }); }
            data.push({ name: m.name, shape: sp.value, keys: keys, mode: AEMCP.enumName(MaskMode, m.maskMode), inverted: m.inverted, color: m.color });
            if (m.maskMode !== MaskMode.ADD && m.maskMode !== MaskMode.NONE) { warnings.push("Mask '" + m.name + "' uses mode " + data[i].mode + "; it is converted as a plain filled path."); }
            if (m.inverted) { warnings.push("Mask '" + m.name + "' is inverted; inversion is not converted."); }
        }
        var align = String(args.alignment || "copy").toLowerCase();
        var S = comp.layers.addShape();
        S.name = String(args.name || (src.name + " Mask Shapes"));
        S.moveBefore(src);
        var st = S.property("ADBE Transform Group"), tt = src.property("ADBE Transform Group");
        if (src.threeDLayer) { S.threeDLayer = true; }
        if (align === "parent") {
            S.parent = src;
            st.property("ADBE Anchor Point").setValue(src.threeDLayer ? [0, 0, 0] : [0, 0]);
            st.property("ADBE Position").setValue(src.threeDLayer ? [0, 0, 0] : [0, 0]);
            st.property("ADBE Scale").setValue(src.threeDLayer ? [100, 100, 100] : [100, 100]);
            st.property("ADBE Rotate Z").setValue(0);
        } else if (align === "copy") {
            if (src.parent) { S.parent = src.parent; }
            var names = ["ADBE Anchor Point", "ADBE Position", "ADBE Scale", "ADBE Rotate Z"];
            if (src.threeDLayer) { names.push("ADBE Orientation", "ADBE Rotate X", "ADBE Rotate Y"); }
            for (i = 0; i < names.length; i++) {
                var srcP = tt.property(names[i]);
                if (srcP.numKeys > 0 || (srcP.expressionEnabled && srcP.expression !== "")) { warnings.push(names[i].replace("ADBE ", "") + " of the source is animated; copied its value at the current time only (use alignment 'parent' to follow the animation)."); }
                st.property(names[i]).setValue(srcP.valueAtTime(comp.time, false));
            }
        } else if (align !== "none") {
            AEMCP.fail("Unknown alignment '" + args.alignment + "'. Valid: copy, parent, none.");
        }
        try { S.inPoint = src.inPoint; S.outPoint = src.outPoint; } catch (eT) {}
        var root = S.property(MN.root), made = [];
        for (i = 0; i < data.length; i++) {
            var d = data[i];
            var g = root.addProperty(MN.group);
            g.name = uniqueName(root, d.name);
            var gi = g.propertyIndex;
            var pathP = g.property(MN.contents).addProperty(MN.path).property("ADBE Vector Shape");
            if (d.keys.length) {
                for (k = 0; k < d.keys.length; k++) { pathP.setValueAtTime(d.keys[k].t, d.keys[k].v); }
            } else {
                pathP.setValue(d.shape);
            }
            if (args.stroke && !isNone(args.stroke)) { applyStroke(root.property(gi).property(MN.contents), { color: args.stroke, width: num(args.strokeWidth, 2) }); }
            var fillColor = has(args, "fill") ? args.fill : (args.useMaskColors ? d.color : "#FFFFFF");
            if (!isNone(fillColor)) { applyFill(root.property(gi).property(MN.contents), { color: fillColor }); }
            made.push({ groupPath: root.property(gi).name, mask: d.name, animated: d.keys.length > 0 });
        }
        if (args.removeMasks) {
            var sorted = idxs.slice(0);
            sorted.sort(function (a, b) { return b - a; });
            var mp2 = maskParade(src);
            for (i = 0; i < sorted.length; i++) { mp2.property(sorted[i]).remove(); }
        }
        var res = { layer: AEMCP.describeLayer(S), source: briefLayer(src), alignment: align, groups: made };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });
}());
