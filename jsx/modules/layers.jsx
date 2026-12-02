/* layers module - ExtendScript handlers: create / list / inspect / order / parent / switches / timing / transform /
   align / distribute / sequence / select / label / source replacement. Text, shape, camera and light layers are
   created by their own modules; every tool here works on any layer type where AE allows it. */
(function () {
    var U = AEMCP.u;

    /* ------------------------------------------------------------ small helpers */
    function errMsg(e) { return e && e.aemcp ? e.message : String(e); }
    function has(o, k) { return U.has(o, k); }
    function r4(n) { return U.round(n, 4); }
    function isAV(L) { return L instanceof AVLayer; }
    function is3D(L) {
        if (L instanceof CameraLayer || L instanceof LightLayer) { return true; }
        return isAV(L) && L.threeDLayer;
    }
    function brief(L) {
        var o = { index: L.index, name: L.name, type: AEMCP.layerType(L) };
        try { o.id = L.id; } catch (e) {}
        return o;
    }
    function timing(L) {
        return { inPoint: r4(L.inPoint), outPoint: r4(L.outPoint), startTime: r4(L.startTime), stretch: L.stretch };
    }
    function briefTiming(L) { return U.extend(brief(L), timing(L)); }
    function compOf(args) { return AEMCP.getComp(args.comp); }
    function tg(L) { return L.property("ADBE Transform Group"); }
    function vadd(a, b) {
        if (typeof a === "number") { return a + (typeof b === "number" ? b : b[0]); }
        var out = [];
        for (var i = 0; i < a.length; i++) { out.push(a[i] + (U.isArray(b) ? (b[i] || 0) : b)); }
        return out;
    }
    /** Move a layer to a 1-based index. */
    function moveToIndex(comp, L, n) {
        n = Math.round(Number(n));
        if (isNaN(n) || n < 1 || n > comp.numLayers) { AEMCP.fail("Target index " + n + " is out of range 1.." + comp.numLayers + "."); }
        if (n === L.index) { return; }
        if (n === 1) { L.moveToBeginning(); }
        else if (n === comp.numLayers) { L.moveToEnd(); }
        else if (n < L.index) { L.moveBefore(comp.layer(n)); }
        else { L.moveAfter(comp.layer(n)); }
    }
    function selectionOf(comp) {
        var s = [];
        for (var i = 0; i < comp.selectedLayers.length; i++) { s.push(comp.selectedLayers[i]); }
        return s;
    }
    function restoreSelection(comp, sel) {
        var i;
        for (i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).selected) { comp.layer(i).selected = false; } }
        for (i = 0; i < sel.length; i++) { try { sel[i].selected = true; } catch (e) {} }
    }
    function addSolidTo(comp, color, name, w, h, pa, dur) {
        return comp.layers.addSolid(color, name, w, h, pa, dur);
    }
    function applyPlacement(comp, L, args) {
        if (has(args, "name")) { L.name = String(args.name); }
        if (has(args, "inPoint")) { L.startTime = AEMCP.time(comp, args.inPoint) - (L.inPoint - L.startTime); }
        if (has(args, "position")) { setTransformValue(L, "ADBE Position", args.position, null, comp, []); }
        if (has(args, "index")) { moveToIndex(comp, L, args.index); }
    }

    /* ------------------------------------------------------------ position / transform values */
    /** Add d to a property (all keyframes if animated, else the static value). */
    function offsetProp(prop, d) {
        if (prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) { prop.setValueAtKey(k, vadd(prop.keyValue(k), d)); }
        } else {
            prop.setValue(vadd(prop.value, d));
        }
    }
    /** Offset a layer's position by [dx, dy, dz] in its parent space (handles separated dimensions and keyframes). */
    function offsetPos(L, dp) {
        var t = tg(L), pos = t.property("ADBE Position");
        if (pos.dimensionsSeparated) {
            if (dp[0]) { offsetProp(t.property("ADBE Position_0"), dp[0]); }
            if (dp[1]) { offsetProp(t.property("ADBE Position_1"), dp[1]); }
            if (dp[2] && is3D(L)) { offsetProp(t.property("ADBE Position_2"), dp[2]); }
            return;
        }
        var d = [dp[0] || 0, dp[1] || 0];
        if (pos.value.length > 2) { d.push(dp[2] || 0); }
        offsetProp(pos, d);
    }
    /** Set one transform property (static or keyframe at time). notes collects human-readable remarks. */
    function setTransformValue(L, matchName, value, time, comp, notes) {
        var t = tg(L), prop = t.property(matchName);
        if (!prop) { AEMCP.fail("Layer '" + L.name + "' has no " + matchName + "."); }
        if (matchName === "ADBE Position" && prop.dimensionsSeparated) {
            var arr = U.isArray(value) ? value : [value, value];
            for (var i = 0; i < arr.length && i < 3; i++) {
                if (i === 2 && !is3D(L)) { break; }
                setTransformValue(L, "ADBE Position_" + i, arr[i], time, comp, notes);
            }
            return;
        }
        var v = AEMCP.fromJSONValue(prop, value);
        if (time !== null && time !== undefined) {
            prop.setValueAtTime(time, v);
        } else if (prop.numKeys > 0) {
            prop.setValueAtTime(comp.time, v);
            notes.push(L.name + ": " + prop.name + " is keyframed - set a keyframe at the current time " + r4(comp.time) + "s.");
        } else {
            prop.setValue(v);
        }
    }

    /* ------------------------------------------------------------ geometry (layer space -> comp space) */
    /** 2D affine of one layer, layer space -> parent space: [a,b,c,d,e,f] maps (x,y) -> (a x + c y + e, b x + d y + f). */
    function layerAffine(L, t) {
        var T = tg(L);
        var a = T.property("ADBE Anchor Point").valueAtTime(t, false);
        var p = T.property("ADBE Position").valueAtTime(t, false);
        var s = T.property("ADBE Scale").valueAtTime(t, false);
        var r = T.property("ADBE Rotate Z").valueAtTime(t, false) * Math.PI / 180;
        var c = Math.cos(r), sn = Math.sin(r), sx = s[0] / 100, sy = s[1] / 100;
        var A = c * sx, B = sn * sx, C = -sn * sy, D = c * sy;
        return [A, B, C, D, p[0] - A * a[0] - C * a[1], p[1] - B * a[0] - D * a[1]];
    }
    function amul(M, N) {
        return [M[0] * N[0] + M[2] * N[1], M[1] * N[0] + M[3] * N[1], M[0] * N[2] + M[2] * N[3], M[1] * N[2] + M[3] * N[3],
            M[0] * N[4] + M[2] * N[5] + M[4], M[1] * N[4] + M[3] * N[5] + M[5]];
    }
    function aapply(M, x, y) { return [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; }
    function chain2D(L) {
        var x = L;
        while (x) { if (is3D(x) || !isAV(x)) { return false; } x = x.parent; }
        return true;
    }
    function compAffine(L, t) {
        var M = layerAffine(L, t), P = L.parent;
        while (P) { M = amul(layerAffine(P, t), M); P = P.parent; }
        return M;
    }

    /** Temporary helper layer whose 3D Point Control evaluates expressions (toComp/toWorld) for 3D layers.
        Created lazily, moved to the bottom, always removed in dispose(). */
    function newProbe(comp) {
        var pr = { comp: comp, L: null, p: null };
        pr.get = function () {
            if (!pr.p) {
                var sel = selectionOf(comp);
                var n = comp.layers.addNull();
                n.name = "__aemcp_probe__";
                pr.L = n;
                n.moveToEnd();
                var fx = n.property("ADBE Effect Parade").addProperty("ADBE Point3D Control");
                pr.p = fx.property(1);
                restoreSelection(comp, sel);
            }
            return pr.p;
        };
        pr.evaluate = function (expr, t) {
            var p = pr.get(), v;
            try { p.expression = expr; v = p.valueAtTime(t, false); }
            catch (e) { AEMCP.fail("Geometry probe failed: " + errMsg(e)); }
            if (p.expressionError) { AEMCP.fail("Geometry probe expression error: " + p.expressionError); }
            return [v[0], v[1], v.length > 2 ? v[2] : 0];
        };
        pr.dispose = function () {
            if (pr.L) { try { pr.L.remove(); } catch (e) {} }
            pr.L = null; pr.p = null;
        };
        return pr;
    }
    function num(n) { var s = String(Number(n)); return s === "NaN" ? "0" : s; }

    /** Layer-space points -> comp-space points at time t. */
    function toCompPoints(L, pts, t, probe) {
        var out = [], i;
        if (chain2D(L)) {
            var M = compAffine(L, t);
            for (i = 0; i < pts.length; i++) { out.push(aapply(M, pts[i][0], pts[i][1])); }
            return out;
        }
        for (i = 0; i < pts.length; i++) {
            var v = probe.evaluate("var r = thisComp.layer(" + L.index + ").toComp([" + num(pts[i][0]) + "," + num(pts[i][1]) +
                ",0]); [r[0], r[1], r.length > 2 ? r[2] : 0]", t);
            out.push([v[0], v[1]]);
        }
        return out;
    }
    function sourceRect(L, t) {
        if (!isAV(L)) { AEMCP.fail("Layer '" + L.name + "' (" + AEMCP.layerType(L) + ") has no content bounds."); }
        var r = L.sourceRectAtTime(t, false);
        return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
    /** Axis-aligned comp-space bounding box of the layer's content at time t (exact for 2D chains; projected for 3D). */
    function layerBounds(L, t, probe) {
        var r = sourceRect(L, t);
        var pts = [[r.left, r.top], [r.left + r.width, r.top], [r.left + r.width, r.top + r.height], [r.left, r.top + r.height]];
        var c = toCompPoints(L, pts, t, probe);
        var minX = c[0][0], maxX = c[0][0], minY = c[0][1], maxY = c[0][1];
        for (var i = 1; i < c.length; i++) {
            minX = Math.min(minX, c[i][0]); maxX = Math.max(maxX, c[i][0]);
            minY = Math.min(minY, c[i][1]); maxY = Math.max(maxY, c[i][1]);
        }
        return { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX, height: maxY - minY,
            centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2, corners: c, sourceRect: r, exact: chain2D(L) };
    }
    function roundBox(b) {
        var o = { left: r4(b.left), top: r4(b.top), right: r4(b.right), bottom: r4(b.bottom), width: r4(b.width),
            height: r4(b.height), centerX: r4(b.centerX), centerY: r4(b.centerY) };
        return o;
    }
    /** Move a layer so its comp-space bounding box shifts by (dx, dy). Exact for 2D chains; iterative for 3D. */
    function moveBoxBy(L, t, probe, dx, dy) {
        if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) { return; }
        if (chain2D(L)) {
            var d = [dx, dy];
            if (L.parent) {
                var M = compAffine(L.parent, t), det = M[0] * M[3] - M[2] * M[1];
                if (Math.abs(det) < 1e-12) { AEMCP.fail("Parent of '" + L.name + "' has zero scale; cannot move the layer."); }
                d = [(M[3] * dx - M[2] * dy) / det, (-M[1] * dx + M[0] * dy) / det];
            }
            offsetPos(L, [d[0], d[1], 0]);
            return;
        }
        var b0 = layerBounds(L, t, probe), tx = b0.centerX + dx, ty = b0.centerY + dy;
        for (var it = 0; it < 3; it++) {
            var b = layerBounds(L, t, probe), ex = tx - b.centerX, ey = ty - b.centerY;
            if (Math.abs(ex) < 0.01 && Math.abs(ey) < 0.01) { return; }
            offsetPos(L, [1, 0, 0]); var bx = layerBounds(L, t, probe); offsetPos(L, [-1, 0, 0]);
            offsetPos(L, [0, 1, 0]); var by = layerBounds(L, t, probe); offsetPos(L, [0, -1, 0]);
            var j11 = bx.centerX - b.centerX, j21 = bx.centerY - b.centerY, j12 = by.centerX - b.centerX, j22 = by.centerY - b.centerY;
            var det2 = j11 * j22 - j12 * j21;
            if (Math.abs(det2) < 1e-9) { offsetPos(L, [ex, ey, 0]); return; }
            offsetPos(L, [(j22 * ex - j12 * ey) / det2, (-j21 * ex + j11 * ey) / det2, 0]);
        }
    }
    function boundsLayers(comp, args) {
        var Ls = AEMCP.getLayers(comp, args.layers), out = [];
        for (var i = 0; i < Ls.length; i++) {
            if (!isAV(Ls[i])) { AEMCP.fail("Layer '" + Ls[i].name + "' is a " + AEMCP.layerType(Ls[i]) + " and has no bounds; leave cameras/lights out."); }
            out.push(Ls[i]);
        }
        return out;
    }
    function unionBox(list) {
        var b = { left: list[0].left, top: list[0].top, right: list[0].right, bottom: list[0].bottom };
        for (var i = 1; i < list.length; i++) {
            b.left = Math.min(b.left, list[i].left); b.top = Math.min(b.top, list[i].top);
            b.right = Math.max(b.right, list[i].right); b.bottom = Math.max(b.bottom, list[i].bottom);
        }
        b.width = b.right - b.left; b.height = b.bottom - b.top;
        b.centerX = (b.left + b.right) / 2; b.centerY = (b.top + b.bottom) / 2;
        return b;
    }
    /** Align each layer's box edge/center to the same edge/center of target box tb. */
    function alignDelta(b, tb, edge) {
        switch (edge) {
            case "left": return [tb.left - b.left, 0];
            case "right": return [tb.right - b.right, 0];
            case "top": return [0, tb.top - b.top];
            case "bottom": return [0, tb.bottom - b.bottom];
            case "hcenter": return [tb.centerX - b.centerX, 0];
            case "vcenter": return [0, tb.centerY - b.centerY];
            case "center": return [tb.centerX - b.centerX, tb.centerY - b.centerY];
        }
        AEMCP.fail("Unknown edge '" + edge + "'. Valid: left, right, top, bottom, hcenter, vcenter, center.");
    }
    function compBox(comp) {
        return { left: 0, top: 0, right: comp.width, bottom: comp.height, width: comp.width, height: comp.height,
            centerX: comp.width / 2, centerY: comp.height / 2 };
    }
    /** Shared runner for geometry tools: creates the probe lazily and always removes it before results are built. */
    function withProbe(comp, fn) {
        var probe = newProbe(comp), r;
        try { r = fn(probe); } finally { probe.dispose(); }
        return r;
    }
    function posResult(L) {
        var o = brief(L), T = tg(L);
        o.position = AEMCP.toJSONValue(T.property("ADBE Position").value);
        o.anchorPoint = AEMCP.toJSONValue(T.property("ADBE Anchor Point").value);
        o.scale = AEMCP.toJSONValue(T.property("ADBE Scale").value);
        return o;
    }

    /* ------------------------------------------------------------ creation */
    AEMCP.register("create_solid", function (args) {
        var comp = compOf(args);
        var col = has(args, "color") ? AEMCP.color(args.color) : [0.5, 0.5, 0.5];
        var w = has(args, "width") ? Math.round(args.width) : comp.width;
        var h = has(args, "height") ? Math.round(args.height) : comp.height;
        if (w < 1 || h < 1 || w > 30000 || h > 30000) { AEMCP.fail("Solid size must be 1..30000 px (got " + w + "x" + h + ")."); }
        var dur = has(args, "duration") ? AEMCP.time(comp, args.duration) : comp.duration;
        var L = addSolidTo(comp, col, has(args, "name") ? String(args.name) : "Solid", w, h, comp.pixelAspect, dur);
        applyPlacement(comp, L, args);
        return AEMCP.describeLayer(L);
    });

    AEMCP.register("create_null", function (args) {
        var comp = compOf(args);
        var L = has(args, "duration") ? comp.layers.addNull(AEMCP.time(comp, args.duration)) : comp.layers.addNull();
        if (!has(args, "name")) { args.name = "Null"; }
        if (args.threeD) { L.threeDLayer = true; }
        applyPlacement(comp, L, args);
        return AEMCP.describeLayer(L);
    });

    AEMCP.register("create_adjustment_layer", function (args) {
        var comp = compOf(args);
        var dur = has(args, "duration") ? AEMCP.time(comp, args.duration) : comp.duration;
        var L = addSolidTo(comp, [1, 1, 1], has(args, "name") ? String(args.name) : "Adjustment Layer", comp.width, comp.height, comp.pixelAspect, dur);
        L.adjustmentLayer = true;
        try { L.label = 5; } catch (e) {}
        applyPlacement(comp, L, args);
        return AEMCP.describeLayer(L);
    });

    AEMCP.register("add_layer_from_item", function (args) {
        var comp = compOf(args);
        var item = AEMCP.getItem(args.item);
        if (!(item instanceof CompItem || item instanceof FootageItem)) { AEMCP.fail("Item '" + item.name + "' is a " + AEMCP.itemType(item) + "; only footage, solids and compositions can become layers."); }
        if (item === comp) { AEMCP.fail("A composition cannot be added to itself."); }
        var L;
        try {
            L = has(args, "duration") ? comp.layers.add(item, AEMCP.time(comp, args.duration)) : comp.layers.add(item);
        } catch (e) { AEMCP.fail("Could not add '" + item.name + "' to '" + comp.name + "': " + errMsg(e)); }
        if (has(args, "time")) { L.startTime = AEMCP.time(comp, args.time); }
        applyPlacement(comp, L, args);
        return AEMCP.describeLayer(L);
    });

    /* ------------------------------------------------------------ inspection */
    var LAYER_TYPES = ["camera", "light", "text", "shape", "null", "adjustment", "precomp", "solid", "audio", "still", "footage"];

    AEMCP.register("list_layers", function (args) {
        var comp = compOf(args), out = [], i, types = null, total = 0;
        if (has(args, "type")) {
            types = U.isArray(args.type) ? args.type : [args.type];
            for (i = 0; i < types.length; i++) {
                types[i] = String(types[i]).toLowerCase();
                if (U.indexOf(LAYER_TYPES, types[i]) < 0) { AEMCP.fail("Unknown layer type '" + types[i] + "'. Valid: " + LAYER_TYPES.join(", ")); }
            }
        }
        var sub = has(args, "name") ? String(args.name).toLowerCase() : null;
        var limit = has(args, "limit") ? Number(args.limit) : 500;
        for (i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i), ty = AEMCP.layerType(L);
            if (types && U.indexOf(types, ty) < 0) { continue; }
            if (sub !== null && L.name.toLowerCase().indexOf(sub) < 0) { continue; }
            if (args.selectedOnly && !L.selected) { continue; }
            if (args.enabledOnly && !L.enabled) { continue; }
            total++;
            if (out.length >= limit) { continue; }
            if (args.detail) { out.push(AEMCP.describeLayer(L)); continue; }
            var o = brief(L);
            o.enabled = L.enabled; o.locked = L.locked;
            if (L.solo) { o.solo = true; }
            if (L.shy) { o.shy = true; }
            if (L.selected) { o.selected = true; }
            if (is3D(L)) { o.threeD = true; }
            o.inPoint = r4(L.inPoint); o.outPoint = r4(L.outPoint);
            if (L.parent) { o.parent = L.parent.index; }
            if (L.label) { o.label = L.label; }
            out.push(o);
        }
        return { comp: comp.name, numLayers: comp.numLayers, matched: total, returned: out.length, layers: out };
    }, { undo: false });

    AEMCP.register("get_layer_info", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer), i;
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var o = AEMCP.describeLayer(L);
        var T = tg(L), tr = {}, sep = false;
        try { sep = T.property("ADBE Position").dimensionsSeparated; } catch (eSep) {}
        for (i = 1; i <= T.numProperties; i++) {
            var p = T.property(i);
            if (/^ADBE Position_/.test(p.matchName) && !sep) { continue; }
            if (!p.isModified && !p.numKeys && !(p.canSetExpression && p.expression) && !args.allTransform &&
                U.indexOf(["ADBE Anchor Point", "ADBE Position", "ADBE Scale", "ADBE Rotate Z", "ADBE Opacity"], p.matchName) < 0) { continue; }
            var e = { value: null };
            try { e.value = AEMCP.toJSONValue(p.valueAtTime(t, false)); } catch (eV) { try { e.value = AEMCP.toJSONValue(p.value); } catch (eV2) {} }
            if (p.numKeys) { e.numKeys = p.numKeys; }
            if (p.canSetExpression && p.expression) { e.expression = p.expression; e.expressionEnabled = p.expressionEnabled; }
            try { if (p.dimensionsSeparated) { e.dimensionsSeparated = true; } } catch (eD) {}
            tr[p.name] = e;
        }
        o.transform = tr;
        o.time = r4(t);
        var fxs = [];
        try {
            var fp = L.property("ADBE Effect Parade");
            for (i = 1; i <= fp.numProperties; i++) { fxs.push({ index: i, name: fp.property(i).name, matchName: fp.property(i).matchName, enabled: fp.property(i).enabled }); }
        } catch (eF) {}
        o.effects = fxs;
        var masks = [];
        try {
            var mp = L.property("ADBE Mask Parade");
            for (i = 1; i <= mp.numProperties; i++) {
                var m = mp.property(i);
                masks.push({ index: i, name: m.name, mode: AEMCP.enumName(MaskMode, m.maskMode), inverted: m.inverted });
            }
        } catch (eM) {}
        o.masks = masks;
        try { o.numMarkers = L.property("ADBE Marker").numKeys; } catch (eK) {}
        try { o.autoOrient = AEMCP.enumName(AutoOrientType, L.autoOrient); } catch (eA) {}
        if (isAV(L)) {
            try { o.quality = AEMCP.enumName(LayerQuality, L.quality); } catch (eQ) {}
            try { o.samplingQuality = AEMCP.enumName(LayerSamplingQuality, L.samplingQuality); } catch (eS) {}
            try { o.frameBlendingType = AEMCP.enumName(FrameBlendingType, L.frameBlendingType); } catch (eB) {}
            try { o.effectsActive = L.effectsActive; o.preserveTransparency = L.preserveTransparency; } catch (eE) {}
            try { o.isTrackMatte = L.isTrackMatte; o.hasTrackMatte = L.hasTrackMatte; } catch (eT) {}
            try { o.canSetTimeRemapEnabled = L.canSetTimeRemapEnabled; } catch (eR) {}
            if (L.source) { try { o.source = AEMCP.describeItem(L.source); } catch (eSo) {} }
            try { o.sourceRect = sourceRect(L, t); } catch (eRc) {}
            if (chain2D(L)) { try { o.compBounds = roundBox(layerBounds(L, t, null)); } catch (eCB) {} }
        }
        return o;
    }, { undo: false });

    AEMCP.register("get_layer_bounds", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var res = withProbe(comp, function (probe) {
            var out = [], boxes = [];
            for (var i = 0; i < Ls.length; i++) {
                var b = layerBounds(Ls[i], t, probe);
                boxes.push(b);
                var o = { layer: Ls[i].name, sourceRect: b.sourceRect, bounds: roundBox(b), exact: b.exact };
                if (args.corners) { o.corners = AEMCP.u.map(b.corners, function (c) { return [r4(c[0]), r4(c[1])]; }); }
                out.push(o);
            }
            return { items: out, union: boxes.length > 1 ? roundBox(unionBox(boxes)) : null };
        });
        for (var j = 0; j < Ls.length; j++) { res.items[j].index = Ls[j].index; }
        return { comp: comp.name, time: r4(t), compSize: [comp.width, comp.height], layers: res.items, union: res.union,
            note: "Bounds are the axis-aligned box of the transformed content rectangle in comp pixels. 3D layers are projected through the active camera (exact=false)." };
    });

    /* ------------------------------------------------------------ delete / duplicate / rename / order / parent */
    AEMCP.register("delete_layers", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), i, locked = [];
        for (i = 0; i < Ls.length; i++) { if (Ls[i].locked) { locked.push(Ls[i].name); } }
        if (locked.length && !args.force) { AEMCP.fail("Locked layers: " + locked.join(", ") + ". Unlock them or pass force=true."); }
        var removed = AEMCP.u.map(Ls, function (L) { return brief(L); });
        for (i = 0; i < Ls.length; i++) {
            if (Ls[i].locked) { Ls[i].locked = false; }
            Ls[i].remove();
        }
        return { comp: comp.name, removed: removed, numLayers: comp.numLayers };
    });

    AEMCP.register("duplicate_layer", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        var n = has(args, "count") ? Math.max(1, Math.round(args.count)) : 1, out = [];
        for (var k = 0; k < n; k++) {
            var d = L.duplicate();
            if (has(args, "newName")) {
                var nm = String(args.newName);
                if (nm.indexOf("#") >= 0) { nm = nm.replace(/#/g, String(k + 1)); }
                else if (n > 1) { nm = nm + " " + (k + 1); }
                d.name = nm;
            }
            out.push(d);
        }
        return { original: brief(L), duplicates: AEMCP.u.map(out, function (d) { return brief(d); }) };
    });

    AEMCP.register("rename_layer", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        if (!has(args, "name") || String(args.name) === "") { AEMCP.fail("'name' is required."); }
        var old = L.name;
        L.name = String(args.name);
        return { index: L.index, oldName: old, name: L.name };
    });

    AEMCP.register("move_layer", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer), from = L.index;
        if (has(args, "before")) {
            var B = AEMCP.getLayer(comp, args.before);
            if (B !== L) { L.moveBefore(B); }
        } else if (has(args, "after")) {
            var A = AEMCP.getLayer(comp, args.after);
            if (A !== L) { L.moveAfter(A); }
        } else if (has(args, "to")) {
            if (args.to === "top") { L.moveToBeginning(); }
            else if (args.to === "bottom") { L.moveToEnd(); }
            else { moveToIndex(comp, L, args.to); }
        } else {
            AEMCP.fail("Give one of: to (index, 'top' or 'bottom'), before (layer), after (layer).");
        }
        return { name: L.name, from: from, index: L.index, numLayers: comp.numLayers };
    });

    AEMCP.register("set_parent", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), P = null, keep = args.keepTransform !== false;
        if (has(args, "parent") && args.parent !== "none") { P = AEMCP.getLayer(comp, args.parent); }
        var out = [];
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            if (P === L) { AEMCP.fail("Layer '" + L.name + "' cannot be its own parent."); }
            var x = P;
            while (x) { if (x === L) { AEMCP.fail("Parenting '" + L.name + "' to '" + P.name + "' would create a loop."); } x = x.parent; }
            if (keep) { L.parent = P; } else { L.setParentWithJump(P); }
            var o = brief(L);
            o.parent = L.parent ? { index: L.parent.index, name: L.parent.name } : null;
            o.position = AEMCP.toJSONValue(tg(L).property("ADBE Position").value);
            out.push(o);
        }
        return { keepTransform: keep, layers: out };
    });

    /* ------------------------------------------------------------ switches */
    var ENUMS = {
        quality: { best: "BEST", draft: "DRAFT", wireframe: "WIREFRAME" },
        samplingQuality: { bilinear: "BILINEAR", bicubic: "BICUBIC" },
        frameBlendingType: { none: "NO_FRAME_BLEND", off: "NO_FRAME_BLEND", frame_mix: "FRAME_MIX", pixel_motion: "PIXEL_MOTION" },
        autoOrient: { off: "NO_AUTO_ORIENT", along_path: "ALONG_PATH", towards_camera: "CAMERA_OR_POINT_OF_INTEREST",
            characters_toward_camera: "CHARACTERS_TOWARD_CAMERA" }
    };
    function enumArg(kind, enumObj, v) {
        var key = String(v).toLowerCase().replace(/[\s\-]+/g, "_"), map = ENUMS[kind];
        if (map[key]) { return enumObj[map[key]]; }
        return AEMCP.enumValue(enumObj, v, kind + " (" + U.keys(map).join(", ") + ")");
    }
    var BOOL_LAYER = ["enabled", "solo", "shy"];
    var BOOL_AV = { threeD: "threeDLayer", motionBlur: "motionBlur", adjustmentLayer: "adjustmentLayer", guideLayer: "guideLayer",
        collapseTransformation: "collapseTransformation", effectsActive: "effectsActive", audioEnabled: "audioEnabled",
        preserveTransparency: "preserveTransparency" };

    AEMCP.register("set_layer_switches", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [], i, k;
        var enumKinds = [["quality", LayerQuality], ["samplingQuality", LayerSamplingQuality], ["frameBlendingType", FrameBlendingType], ["autoOrient", AutoOrientType]];
        var any = has(args, "locked");
        for (k = 0; k < BOOL_LAYER.length; k++) { if (has(args, BOOL_LAYER[k])) { any = true; } }
        for (k in BOOL_AV) { if (BOOL_AV.hasOwnProperty(k) && has(args, k)) { any = true; } }
        for (k = 0; k < enumKinds.length; k++) { if (has(args, enumKinds[k][0])) { any = true; } }
        if (!any) { AEMCP.fail("No switch given. Use any of: enabled, solo, shy, locked, threeD, motionBlur, adjustmentLayer, guideLayer, collapseTransformation, effectsActive, audioEnabled, preserveTransparency, quality, samplingQuality, frameBlendingType, autoOrient."); }
        for (i = 0; i < Ls.length; i++) {
            var L = Ls[i], res = brief(L), applied = [], errors = [], skipped = [];
            var wasLocked = L.locked;
            if (wasLocked) { L.locked = false; }
            for (k = 0; k < BOOL_LAYER.length; k++) {
                var nm = BOOL_LAYER[k];
                if (!has(args, nm)) { continue; }
                try { L[nm] = !!args[nm]; applied.push(nm); } catch (e1) { errors.push(nm + ": " + errMsg(e1)); }
            }
            for (k in BOOL_AV) {
                if (!BOOL_AV.hasOwnProperty(k) || !has(args, k)) { continue; }
                if (!isAV(L)) { skipped.push(k); continue; }
                try { L[BOOL_AV[k]] = !!args[k]; applied.push(k); } catch (e2) { errors.push(k + ": " + errMsg(e2)); }
            }
            for (k = 0; k < enumKinds.length; k++) {
                var ek = enumKinds[k][0];
                if (!has(args, ek)) { continue; }
                if (ek !== "autoOrient" && !isAV(L)) { skipped.push(ek); continue; }
                try {
                    var ev = enumArg(ek, enumKinds[k][1], args[ek]);
                    if (ek === "autoOrient") { L.autoOrient = ev; } else { L[ek] = ev; }
                    applied.push(ek);
                } catch (e3) { if (e3.aemcp && e3.message.indexOf("Unknown") === 0) { throw e3; } errors.push(ek + ": " + errMsg(e3)); }
            }
            var lockTo = has(args, "locked") ? !!args.locked : wasLocked;
            try { L.locked = lockTo; if (has(args, "locked")) { applied.push("locked"); } } catch (e4) { errors.push("locked: " + errMsg(e4)); }
            res.applied = applied;
            if (skipped.length) { res.skipped = skipped; }
            if (errors.length) { res.errors = errors; }
            res.state = { enabled: L.enabled, solo: L.solo, shy: L.shy, locked: L.locked };
            if (isAV(L)) {
                res.state.threeD = L.threeDLayer; res.state.motionBlur = L.motionBlur; res.state.adjustmentLayer = L.adjustmentLayer;
                res.state.guideLayer = L.guideLayer; res.state.collapseTransformation = L.collapseTransformation;
                res.state.quality = AEMCP.enumName(LayerQuality, L.quality);
                try { res.state.samplingQuality = AEMCP.enumName(LayerSamplingQuality, L.samplingQuality); } catch (eS) {}
                try { res.state.frameBlendingType = AEMCP.enumName(FrameBlendingType, L.frameBlendingType); } catch (eF) {}
                res.state.effectsActive = L.effectsActive; res.state.audioEnabled = L.audioEnabled;
                res.state.preserveTransparency = L.preserveTransparency;
            }
            try { res.state.autoOrient = AEMCP.enumName(AutoOrientType, L.autoOrient); } catch (eA) {}
            out.push(res);
        }
        return { layers: out };
    });

    AEMCP.register("set_blending_mode", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [];
        var mode = has(args, "mode") ? AEMCP.enumValue(BlendingMode, args.mode, "blending mode") : null;
        if (mode === null && !has(args, "preserveTransparency")) { AEMCP.fail("Give 'mode' and/or 'preserveTransparency'."); }
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            if (!isAV(L)) { AEMCP.fail("Layer '" + L.name + "' (" + AEMCP.layerType(L) + ") has no blending mode."); }
            if (mode !== null) { L.blendingMode = mode; }
            if (has(args, "preserveTransparency")) { L.preserveTransparency = !!args.preserveTransparency; }
            var o = brief(L);
            o.blendingMode = AEMCP.enumName(BlendingMode, L.blendingMode);
            o.preserveTransparency = L.preserveTransparency;
            out.push(o);
        }
        return { layers: out };
    });

    var MATTE = { alpha: "ALPHA", alpha_inverted: "ALPHA_INVERTED", luma: "LUMA", luma_inverted: "LUMA_INVERTED", none: "NO_TRACK_MATTE" };
    AEMCP.register("set_track_matte", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        if (!isAV(L)) { AEMCP.fail("Layer '" + L.name + "' cannot have a track matte."); }
        var tkey = String(has(args, "type") ? args.type : "alpha").toLowerCase().replace(/[\s\-]+/g, "_");
        if (!MATTE[tkey]) { AEMCP.fail("Unknown matte type '" + args.type + "'. Valid: " + U.keys(MATTE).join(", ")); }
        var type = TrackMatteType[MATTE[tkey]], M = null, method;
        if (tkey !== "none") {
            if (!has(args, "matte")) { AEMCP.fail("'matte' (the layer to use as matte) is required unless type is 'none'."); }
            M = AEMCP.getLayer(comp, args.matte);
            if (M === L) { AEMCP.fail("A layer cannot be its own track matte."); }
        }
        var modern = typeof L.setTrackMatte === "function", prev = null;
        try { prev = L.trackMatteLayer; } catch (eP) {}
        if (modern) {
            if (tkey === "none") {
                L.removeTrackMatte();
                try { if (L.trackMatteType !== TrackMatteType.NO_TRACK_MATTE) { L.trackMatteType = TrackMatteType.NO_TRACK_MATTE; } } catch (eN) {}
                if (prev && args.hideMatte !== false) { try { prev.enabled = true; } catch (eV) {} }
            } else { L.setTrackMatte(M, type); }
            method = "setTrackMatte";
        } else {
            if (M) { M.moveBefore(L); }
            L.trackMatteType = type;
            method = "legacy (matte moved directly above the layer)";
        }
        if (M && args.hideMatte !== false) { try { M.enabled = false; } catch (eH) {} }
        var o = brief(L);
        o.trackMatteType = AEMCP.enumName(TrackMatteType, L.trackMatteType);
        try { o.trackMatteLayer = L.trackMatteLayer ? brief(L.trackMatteLayer) : null; } catch (e1) {}
        if (M) { o.matteEnabled = M.enabled; }
        o.method = method;
        return o;
    });

    /* ------------------------------------------------------------ timing */
    AEMCP.register("set_layer_timing", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [];
        if (!has(args, "inPoint") && !has(args, "outPoint") && !has(args, "startTime") && !has(args, "stretch")) {
            AEMCP.fail("Give at least one of inPoint, outPoint, startTime, stretch.");
        }
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            if (has(args, "stretch")) {
                if (Number(args.stretch) === 0) { AEMCP.fail("stretch cannot be 0."); }
                L.stretch = Number(args.stretch);
            }
            if (has(args, "startTime")) { L.startTime = AEMCP.time(comp, args.startTime); }
            var ni = has(args, "inPoint") ? AEMCP.time(comp, args.inPoint) : L.inPoint;
            var no = has(args, "outPoint") ? AEMCP.time(comp, args.outPoint) : L.outPoint;
            if (no <= ni) { AEMCP.fail("Layer '" + L.name + "': out point (" + r4(no) + "s) must be after in point (" + r4(ni) + "s)."); }
            // AE 26 keeps the duration when inPoint is set (the out point slides), so always set in first, then out.
            L.inPoint = ni;
            L.outPoint = no;
            out.push(briefTiming(L));
        }
        return { layers: out };
    });

    AEMCP.register("split_layer", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        if (t <= L.inPoint + 1e-6 || t >= L.outPoint - 1e-6) {
            AEMCP.fail("Split time " + r4(t) + "s must be inside the layer (" + r4(L.inPoint) + "s .. " + r4(L.outPoint) + "s).");
        }
        var wasLocked = L.locked;
        if (wasLocked) { L.locked = false; }
        var op = L.outPoint, D = L.duplicate();
        L.outPoint = t;
        D.inPoint = t;
        D.outPoint = op;
        if (has(args, "newName")) { D.name = String(args.newName); }
        if (wasLocked) { L.locked = true; D.locked = true; }
        return { first: briefTiming(L), second: briefTiming(D), note: "The second part is the new layer directly above the original." };
    });

    AEMCP.register("trim_layers_to_work_area", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [], skipped = [];
        var ws = comp.workAreaStart, we = comp.workAreaStart + comp.workAreaDuration;
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            if (L.outPoint <= ws || L.inPoint >= we) { skipped.push({ name: L.name, reason: "outside the work area" }); continue; }
            var ni = Math.max(L.inPoint, ws), no = Math.min(L.outPoint, we);
            L.inPoint = ni;
            L.outPoint = no;
            out.push(briefTiming(L));
        }
        return { workArea: [r4(ws), r4(we)], layers: out, skipped: skipped };
    });

    AEMCP.register("shift_layers_in_time", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [];
        if (!has(args, "offset")) { AEMCP.fail("'offset' is required (seconds, or '12f' frames; negative moves earlier)."); }
        var d = AEMCP.time(comp, args.offset);
        for (var i = 0; i < Ls.length; i++) { Ls[i].startTime = Ls[i].startTime + d; out.push(briefTiming(Ls[i])); }
        return { offset: r4(d), layers: out };
    });

    AEMCP.register("reverse_layer_time", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [];
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i], ip = snapFrame(comp, L.inPoint), op = snapFrame(comp, L.outPoint), st = snapFrame(comp, L.startTime);
            L.stretch = -L.stretch;
            L.startTime = ip + op - st;
            L.inPoint = ip;
            L.outPoint = op;
            out.push(briefTiming(L));
        }
        return { layers: out, note: "In/out points are kept; the content now plays backwards (negative stretch)." };
    });

    /** Snap a time to the comp frame grid when it is within 2% of a frame (AE stores reversed out points slightly off-grid). */
    function snapFrame(comp, x) {
        var f = x * comp.frameRate, rf = Math.round(f);
        return Math.abs(f - rf) < 0.02 ? rf / comp.frameRate : x;
    }
    function timeRemapProp(L) {
        var p = L.property("ADBE Time Remapping");
        if (!p) { AEMCP.fail("Layer '" + L.name + "' has no Time Remap property."); }
        return p;
    }
    AEMCP.register("enable_time_remap", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [], on = args.enabled !== false;
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            if (!isAV(L) || !L.canSetTimeRemapEnabled) { AEMCP.fail("Time remapping is not available on '" + L.name + "' (" + AEMCP.layerType(L) + "). It works on footage and precomp layers."); }
            L.timeRemapEnabled = on;
            var o = brief(L);
            o.timeRemapEnabled = L.timeRemapEnabled;
            if (on) { o.numKeys = timeRemapProp(L).numKeys; }
            out.push(o);
        }
        return { layers: out };
    });

    AEMCP.register("freeze_frame", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        if (!isAV(L) || !L.canSetTimeRemapEnabled) { AEMCP.fail("Freeze frame needs time remapping, which '" + L.name + "' (" + AEMCP.layerType(L) + ") does not support. Use a footage or precomp layer."); }
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        if (!L.timeRemapEnabled) { L.timeRemapEnabled = true; }
        var tr = timeRemapProp(L);
        var src = tr.valueAtTime(t, false);
        var keyT = L.inPoint;
        tr.setValueAtTime(keyT, src);
        for (var k = tr.numKeys; k >= 1; k--) {
            if (Math.abs(tr.keyTime(k) - keyT) > 1e-6) { tr.removeKey(k); }
        }
        tr.setInterpolationTypeAtKey(1, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
        if (args.extendToCompEnd) { L.outPoint = comp.duration; }
        var o = briefTiming(L);
        o.frozenSourceTime = r4(src);
        o.timeRemapKeys = tr.numKeys;
        return o;
    });

    /* ------------------------------------------------------------ transform */
    var TRANSFORM_KEYS = { anchorPoint: "ADBE Anchor Point", position: "ADBE Position", scale: "ADBE Scale", rotation: "ADBE Rotate Z",
        zRotation: "ADBE Rotate Z", opacity: "ADBE Opacity", orientation: "ADBE Orientation", xRotation: "ADBE Rotate X", yRotation: "ADBE Rotate Y" };
    var ONLY_3D = { orientation: 1, xRotation: 1, yRotation: 1 };

    AEMCP.register("set_transform", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [], notes = [], k, given = [];
        for (k in TRANSFORM_KEYS) { if (TRANSFORM_KEYS.hasOwnProperty(k) && has(args, k)) { given.push(k); } }
        if (!given.length) { AEMCP.fail("Give at least one of: " + U.keys(TRANSFORM_KEYS).join(", ") + "."); }
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : null;
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            for (var g = 0; g < given.length; g++) {
                k = given[g];
                if (ONLY_3D[k] && !is3D(L)) { notes.push(L.name + ": " + k + " skipped (2D layer; enable threeD first)."); continue; }
                var v = args[k];
                if (args.relative) {
                    var prop = tg(L).property(TRANSFORM_KEYS[k]);
                    var cur = t !== null ? prop.valueAtTime(t, true) : prop.value;
                    if (k === "scale" && !U.isArray(v)) { v = [v, v, v]; }
                    v = vadd(cur, v);
                }
                setTransformValue(L, TRANSFORM_KEYS[k], v, t, comp, notes);
            }
            var o = brief(L);
            o.transform = AEMCP.describeLayer(L).transform;
            out.push(o);
        }
        var res = { layers: out };
        if (t !== null) { res.keyframeTime = r4(t); }
        if (notes.length) { res.notes = notes; }
        return res;
    });

    AEMCP.register("reset_transform", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), out = [];
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i], T = tg(L);
            if (!isAV(L)) { AEMCP.fail("reset_transform works on AV layers (not cameras/lights): '" + L.name + "'."); }
            var only = args.properties || null;
            var plan = [["anchorPoint", "ADBE Anchor Point"], ["position", "ADBE Position"], ["scale", "ADBE Scale"], ["rotation", "ADBE Rotate Z"],
                ["opacity", "ADBE Opacity"], ["orientation", "ADBE Orientation"], ["xRotation", "ADBE Rotate X"], ["yRotation", "ADBE Rotate Y"]];
            var w = L.width, h = L.height;
            if (L instanceof TextLayer || L instanceof ShapeLayer) { w = 0; h = 0; }
            for (var p = 0; p < plan.length; p++) {
                if (only && U.indexOf(only, plan[p][0]) < 0) { continue; }
                if (ONLY_3D[plan[p][0]] && !is3D(L)) { continue; }
                var prop = T.property(plan[p][1]);
                if (plan[p][1] === "ADBE Position" && prop.dimensionsSeparated) { prop.dimensionsSeparated = false; }
                while (prop.numKeys > 0) { prop.removeKey(prop.numKeys); }
                if (prop.canSetExpression && prop.expression) { prop.expression = ""; }
                var v;
                switch (plan[p][0]) {
                    case "anchorPoint": v = is3D(L) ? [w / 2, h / 2, 0] : [w / 2, h / 2]; break;
                    case "position": v = is3D(L) ? [comp.width / 2, comp.height / 2, 0] : [comp.width / 2, comp.height / 2]; break;
                    case "scale": v = is3D(L) ? [100, 100, 100] : [100, 100]; break;
                    case "opacity": v = 100; break;
                    case "orientation": v = [0, 0, 0]; break;
                    default: v = 0;
                }
                prop.setValue(v);
            }
            var o = brief(L);
            o.transform = AEMCP.describeLayer(L).transform;
            out.push(o);
        }
        return { layers: out, note: "Keyframes and expressions on the reset properties were removed." };
    });

    AEMCP.register("center_anchor_point", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args), notes = [];
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        withProbe(comp, function (probe) {
            for (var i = 0; i < Ls.length; i++) {
                var L = Ls[i], T = tg(L), ap = T.property("ADBE Anchor Point");
                if (ap.numKeys > 0) { notes.push(L.name + ": anchor point is keyframed - skipped."); continue; }
                var r = sourceRect(L, t), A = ap.value;
                var nx = r.left + r.width / 2, ny = r.top + r.height / 2;
                var d;
                if (chain2D(L)) {
                    var M = layerAffine(L, t), dx = nx - A[0], dy = ny - A[1];
                    d = [M[0] * dx + M[2] * dy, M[1] * dx + M[3] * dy, 0];
                } else {
                    var az = A.length > 2 ? A[2] : 0;
                    var ex = "var L = thisComp.layer(" + L.index + "); var w = L.toWorld([%X,%Y," + num(az) + "]); var r = L.hasParent ? L.parent.fromWorld(w) : w; [r[0], r[1], r.length > 2 ? r[2] : 0]";
                    var p0 = probe.evaluate(ex.replace("%X", num(A[0])).replace("%Y", num(A[1])), t);
                    var p1 = probe.evaluate(ex.replace("%X", num(nx)).replace("%Y", num(ny)), t);
                    d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
                }
                var na = A.length > 2 ? [nx, ny, A[2]] : [nx, ny];
                ap.setValue(na);
                offsetPos(L, d);
                if (T.property("ADBE Position").numKeys > 0 || T.property("ADBE Scale").numKeys > 0 || T.property("ADBE Rotate Z").numKeys > 0) {
                    notes.push(L.name + ": animated transform - compensation is exact at " + r4(t) + "s only.");
                }
            }
        });
        var res = { layers: AEMCP.u.map(Ls, posResult) };
        if (notes.length) { res.notes = notes; }
        return res;
    });

    function alignRun(comp, Ls, t, edge, relTo, toLayer) {
        return withProbe(comp, function (probe) {
            var boxes = [], i, tb;
            for (i = 0; i < Ls.length; i++) { boxes.push(layerBounds(Ls[i], t, probe)); }
            if (relTo === "comp") { tb = compBox(comp); }
            else if (relTo === "layer") { tb = layerBounds(toLayer, t, probe); }
            else { tb = unionBox(boxes); }
            for (i = 0; i < Ls.length; i++) {
                if (Ls[i] === toLayer) { continue; }
                var d = alignDelta(boxes[i], tb, edge);
                moveBoxBy(Ls[i], t, probe, d[0], d[1]);
            }
            return tb;
        });
    }

    AEMCP.register("center_layers", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var axis = String(args.axis || "both").toLowerCase();
        var edge = axis === "x" || axis === "horizontal" ? "hcenter" : (axis === "y" || axis === "vertical" ? "vcenter" : "center");
        alignRun(comp, Ls, t, edge, "comp", null);
        return { axis: axis, layers: AEMCP.u.map(Ls, posResult), note: "Visual content bounds are centered; animated positions are shifted as a whole." };
    });

    AEMCP.register("align_layers", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var edge = String(args.edge || "").toLowerCase();
        var rel = String(args.relativeTo || (Ls.length > 1 ? "selection" : "comp")).toLowerCase();
        if (U.indexOf(["comp", "selection", "layer"], rel) < 0) { AEMCP.fail("relativeTo must be 'comp', 'selection' or 'layer'."); }
        var toLayer = null;
        if (rel === "layer") {
            if (!has(args, "toLayer")) { AEMCP.fail("relativeTo='layer' needs 'toLayer'."); }
            toLayer = AEMCP.getLayer(comp, args.toLayer);
        }
        if (rel === "selection" && Ls.length < 2) { AEMCP.fail("Aligning to the selection needs at least 2 layers; use relativeTo='comp'."); }
        alignDelta({ left: 0, right: 0, top: 0, bottom: 0, centerX: 0, centerY: 0 }, { left: 0, right: 0, top: 0, bottom: 0, centerX: 0, centerY: 0 }, edge);
        var tb = alignRun(comp, Ls, t, edge, rel, toLayer);
        return { edge: edge, relativeTo: rel, target: roundBox(tb), layers: AEMCP.u.map(Ls, posResult) };
    });

    AEMCP.register("distribute_layers", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var axis = String(args.axis || "horizontal").toLowerCase();
        var hor = axis === "horizontal" || axis === "x";
        if (!hor && axis !== "vertical" && axis !== "y") { AEMCP.fail("axis must be 'horizontal' or 'vertical'."); }
        var by = String(args.by || "center").toLowerCase();
        var spacing = has(args, "spacing") ? Number(args.spacing) : null;
        if (spacing === null && Ls.length < 3) { AEMCP.fail("Distributing needs at least 3 layers (or give 'spacing' with 2+)."); }
        if (Ls.length < 2) { AEMCP.fail("Distributing needs at least 2 layers."); }
        var order = withProbe(comp, function (probe) {
            var items = [], i;
            for (i = 0; i < Ls.length; i++) { items.push({ L: Ls[i], b: layerBounds(Ls[i], t, probe) }); }
            items.sort(function (a, b) { return hor ? a.b.centerX - b.b.centerX : a.b.centerY - b.b.centerY; });
            var n = items.length, lo = hor ? "left" : "top", hi = hor ? "right" : "bottom", c = hor ? "centerX" : "centerY", size = hor ? "width" : "height";
            var targets = [];
            if (spacing !== null || by === "gap" || by === "gaps") {
                var gap = spacing;
                if (gap === null) {
                    var sum = 0;
                    for (i = 0; i < n; i++) { sum += items[i].b[size]; }
                    gap = (items[n - 1].b[hi] - items[0].b[lo] - sum) / (n - 1);
                }
                var cur = items[0].b[lo];
                for (i = 0; i < n; i++) { targets.push(cur - items[i].b[lo]); cur += items[i].b[size] + gap; }
            } else {
                var c0 = items[0].b[c], c1 = items[n - 1].b[c];
                for (i = 0; i < n; i++) { targets.push(c0 + (c1 - c0) * i / (n - 1) - items[i].b[c]); }
            }
            for (i = 0; i < n; i++) { moveBoxBy(items[i].L, t, probe, hor ? targets[i] : 0, hor ? 0 : targets[i]); }
            return AEMCP.u.map(items, function (it) { return it.L; });
        });
        return { axis: hor ? "horizontal" : "vertical", by: spacing !== null ? "spacing" : by, spacing: spacing, layers: AEMCP.u.map(order, posResult) };
    });

    AEMCP.register("fit_layer_to_comp", function (args) {
        var comp = compOf(args), Ls = boundsLayers(comp, args), out = [];
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        var mode = String(args.mode || "fit").toLowerCase();
        if (U.indexOf(["fit", "fill", "stretch", "fit_width", "fit_height"], mode) < 0) { AEMCP.fail("mode must be fit, fill, stretch, fit_width or fit_height."); }
        var notes = [];
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i], r = sourceRect(L, t);
            if (r.width <= 0 || r.height <= 0) { notes.push(L.name + ": empty content, skipped."); continue; }
            var fx = comp.width / r.width * 100, fy = comp.height / r.height * 100, s;
            if (mode === "fit") { s = [Math.min(fx, fy), Math.min(fx, fy)]; }
            else if (mode === "fill") { s = [Math.max(fx, fy), Math.max(fx, fy)]; }
            else if (mode === "fit_width") { s = [fx, fx]; }
            else if (mode === "fit_height") { s = [fy, fy]; }
            else { s = [fx, fy]; }
            if (L.parent) { notes.push(L.name + ": parented - scale is relative to the parent."); }
            setTransformValue(L, "ADBE Scale", s, null, comp, notes);
        }
        if (args.center !== false) { alignRun(comp, Ls, t, "center", "comp", null); }
        for (var j = 0; j < Ls.length; j++) { out.push(posResult(Ls[j])); }
        var res = { mode: mode, layers: out };
        if (notes.length) { res.notes = notes; }
        return res;
    });

    /* ------------------------------------------------------------ sequencing */
    /** Layers in the given order ("selected" = selection order, "all" = top to bottom). */
    function orderedLayers(comp, refs) { return AEMCP.getLayers(comp, refs); }
    AEMCP.register("sequence_layers", function (args) {
        var comp = compOf(args), Ls = orderedLayers(comp, args.layers), out = [];
        if (args.reverse) { Ls.reverse(); }
        var overlap = has(args, "overlap") ? AEMCP.time(comp, args.overlap) : 0;
        var cur = has(args, "startAt") ? AEMCP.time(comp, args.startAt) : Ls[0].inPoint;
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            L.startTime = L.startTime + (cur - L.inPoint);
            cur = L.outPoint - overlap;
            out.push(briefTiming(L));
        }
        return { overlap: r4(overlap), layers: out };
    });

    AEMCP.register("stagger_layers", function (args) {
        var comp = compOf(args), Ls = orderedLayers(comp, args.layers), out = [];
        if (args.reverse) { Ls.reverse(); }
        if (!has(args, "offset")) { AEMCP.fail("'offset' is required (seconds or '5f')."); }
        var off = AEMCP.time(comp, args.offset);
        var start = has(args, "startAt") ? AEMCP.time(comp, args.startAt) : Ls[0].inPoint;
        for (var i = 0; i < Ls.length; i++) {
            var L = Ls[i];
            L.startTime = L.startTime + (start + i * off - L.inPoint);
            out.push(briefTiming(L));
        }
        return { offset: r4(off), layers: out };
    });

    AEMCP.register("sort_layers", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, has(args, "layers") ? args.layers : "all");
        var by = String(args.by || "name");
        var keyFns = {
            name: function (L) { return L.name.toLowerCase(); },
            inPoint: function (L) { return L.inPoint; },
            outPoint: function (L) { return L.outPoint; },
            startTime: function (L) { return L.startTime; },
            duration: function (L) { return L.outPoint - L.inPoint; },
            label: function (L) { return L.label; },
            type: function (L) { return AEMCP.layerType(L); }
        };
        var f = keyFns[by];
        if (!f) { AEMCP.fail("Unknown sort key '" + by + "'. Valid: " + U.keys(keyFns).join(", ")); }
        var top = comp.numLayers, i;
        var items = AEMCP.u.map(Ls, function (L) { if (L.index < top) { top = L.index; } return { L: L, k: f(L), i: L.index }; });
        items.sort(function (a, b) {
            var r = a.k < b.k ? -1 : (a.k > b.k ? 1 : a.i - b.i);
            return args.descending ? -r : r;
        });
        var first = items[0].L;
        if (first.index !== top) { first.moveBefore(comp.layer(top)); }
        for (i = 1; i < items.length; i++) { items[i].L.moveAfter(items[i - 1].L); }
        return { by: by, descending: !!args.descending, layers: AEMCP.u.map(items, function (it) { return brief(it.L); }) };
    });

    /* ------------------------------------------------------------ selection / label / comment / source */
    AEMCP.register("select_layers", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), i;
        if (args.deselectOthers !== false) {
            for (i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).selected) { comp.layer(i).selected = false; } }
        }
        for (i = 0; i < Ls.length; i++) { Ls[i].selected = true; }
        return { comp: comp.name, selected: AEMCP.u.map(selectionOf(comp), function (L) { return brief(L); }) };
    });

    AEMCP.register("deselect_all_layers", function (args) {
        var comp = compOf(args), n = 0;
        for (var i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).selected) { comp.layer(i).selected = false; n++; } }
        return { comp: comp.name, deselected: n };
    });

    var LABELS = ["none", "red", "yellow", "aqua", "pink", "lavender", "peach", "sea_foam", "blue", "green", "purple", "orange",
        "brown", "fuchsia", "cyan", "sandstone", "dark_green"];
    AEMCP.register("set_layer_label", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers), n;
        if (!has(args, "label")) { AEMCP.fail("'label' is required (0-16 or a color name)."); }
        if (typeof args.label === "number" || /^\d+$/.test(String(args.label))) { n = Number(args.label); }
        else { n = U.indexOf(LABELS, String(args.label).toLowerCase().replace(/[\s\-]+/g, "_")); }
        if (n < 0 || n > 16 || isNaN(n)) { AEMCP.fail("Unknown label '" + args.label + "'. Use 0-16 or: " + LABELS.join(", ")); }
        for (var i = 0; i < Ls.length; i++) { Ls[i].label = n; }
        return { label: n, labelName: LABELS[n], layers: AEMCP.u.map(Ls, function (L) { return brief(L); }) };
    });

    AEMCP.register("set_layer_comment", function (args) {
        var comp = compOf(args), Ls = AEMCP.getLayers(comp, args.layers);
        var c = has(args, "comment") ? String(args.comment) : "";
        for (var i = 0; i < Ls.length; i++) { Ls[i].comment = args.append && Ls[i].comment ? Ls[i].comment + "\n" + c : c; }
        return { layers: AEMCP.u.map(Ls, function (L) { var o = brief(L); o.comment = L.comment; return o; }) };
    });

    AEMCP.register("replace_layer_source", function (args) {
        var comp = compOf(args), L = AEMCP.getLayer(comp, args.layer);
        if (!isAV(L) || L instanceof TextLayer || L instanceof ShapeLayer) { AEMCP.fail("Layer '" + L.name + "' (" + AEMCP.layerType(L) + ") has no replaceable source."); }
        var item = AEMCP.getItem(args.item);
        if (!(item instanceof CompItem || item instanceof FootageItem)) { AEMCP.fail("Item '" + item.name + "' is a " + AEMCP.itemType(item) + "; the new source must be footage, a solid or a composition."); }
        if (item === comp) { AEMCP.fail("A composition cannot contain itself."); }
        var old = L.source ? { id: L.source.id, name: L.source.name } : null;
        try { L.replaceSource(item, args.fixExpressions !== false); }
        catch (e) { AEMCP.fail("replaceSource failed: " + errMsg(e)); }
        var o = AEMCP.describeLayer(L);
        o.previousSource = old;
        return o;
    });
}());
