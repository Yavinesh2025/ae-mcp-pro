/* animation module - properties, keyframes, easing, expressions.
   Works on ANY property resolved by AEMCP.getProp(layer, path) (transform, effect params, masks, shapes, text...). */
(function () {

    /* ============================================================ helpers */
    var KIT = KeyframeInterpolationType;
    var EASE_INFL = 33.333;

    function num(v, d) { return (v === undefined || v === null || v === "") ? d : Number(v); }
    function jv(v) { return (typeof v === "number") ? AEMCP.u.round(v, 6) : AEMCP.toJSONValue(v); }
    function rt(t) { return AEMCP.u.round(t, 4); }
    function q(s) { return AEMCP.json.stringify(String(s)); }

    function resolveLayer(args) {
        var comp = AEMCP.getComp(args.comp);
        var layer = AEMCP.getLayer(comp, args.layer);
        return { comp: comp, layer: layer };
    }
    function requireLeaf(prop) {
        if (!AEMCP.isLeaf(prop)) {
            var kids = [];
            try { for (var i = 1; i <= prop.numProperties; i++) { kids.push(prop.property(i).name); } } catch (e) {}
            AEMCP.fail("'" + AEMCP.propPath(prop) + "' is a property group, not a property." +
                (kids.length ? " Its children: " + kids.join(", ") : ""));
        }
        return prop;
    }
    /** {comp, layer, prop} from args.comp/layer/property (prop must be a leaf). */
    function resolve(args, pathKey) {
        var r = resolveLayer(args);
        var path = args[pathKey || "property"];
        if (path === undefined || path === null || path === "") { AEMCP.fail("'" + (pathKey || "property") + "' (property path) is required."); }
        r.prop = requireLeaf(AEMCP.getProp(r.layer, path));
        return r;
    }
    function requireAnimatable(prop) {
        if (!prop.canVaryOverTime) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' cannot be keyframed."); }
        if (prop.dimensionsSeparated) {
            AEMCP.fail("'" + AEMCP.propPath(prop) + "' has separated dimensions. Keyframe 'X Position' / 'Y Position' (/'Z Position') instead, or call separate_dimensions with separated=false.");
        }
        return prop;
    }
    function hasExpr(prop) {
        try { return prop.canSetExpression && prop.expression !== ""; } catch (e) { return false; }
    }
    function frameEps(comp) { return 0.5 / (comp ? comp.frameRate : 30); }

    /** number of KeyframeEase objects a key of this property takes */
    function easeDims(prop) {
        if (prop.numKeys > 0) { try { return prop.keyInTemporalEase(1).length; } catch (e) {} }
        var t = prop.propertyValueType;
        if (t === PropertyValueType.TwoD) { return 2; }
        if (t === PropertyValueType.ThreeD) { return 3; }
        return 1;
    }
    function valueDims(prop) {
        var v;
        try { v = prop.value; } catch (e) { return 1; }
        return AEMCP.u.isArray(v) ? v.length : 1;
    }
    function mkEase(dims, speed, infl) {
        var out = [];
        for (var i = 0; i < dims; i++) {
            var s = AEMCP.u.isArray(speed) ? num(speed[Math.min(i, speed.length - 1)], 0) : num(speed, 0);
            var f = AEMCP.u.isArray(infl) ? num(infl[Math.min(i, infl.length - 1)], EASE_INFL) : num(infl, EASE_INFL);
            if (f < 0.1) { f = 0.1; }
            if (f > 100) { f = 100; }
            out.push(new KeyframeEase(s, f));
        }
        return out;
    }
    function easeToJSON(arr) {
        return AEMCP.u.map(arr, function (e) { return { speed: AEMCP.u.round(e.speed, 4), influence: AEMCP.u.round(e.influence, 4) }; });
    }
    function interpName(v) {
        if (v === KIT.LINEAR) { return "linear"; }
        if (v === KIT.BEZIER) { return "bezier"; }
        if (v === KIT.HOLD) { return "hold"; }
        return String(v);
    }
    function interpValue(name) {
        var n = AEMCP.u.norm(name);
        if (n === "linear") { return KIT.LINEAR; }
        if (n === "bezier") { return KIT.BEZIER; }
        if (n === "hold") { return KIT.HOLD; }
        AEMCP.fail("Unknown interpolation '" + name + "'. Valid: linear, bezier, hold.");
    }
    function checkInterp(prop, type) {
        if (!prop.isInterpolationTypeValid(type)) {
            AEMCP.fail("'" + AEMCP.propPath(prop) + "' does not support " + interpName(type) + " interpolation" +
                (type !== KIT.HOLD ? " (only hold works for this property type)." : "."));
        }
    }

    /** index of the key at time t (within half a frame), or -1 */
    function keyAt(prop, t, comp) {
        if (prop.numKeys < 1) { return -1; }
        var k = prop.nearestKeyIndex(t);
        return Math.abs(prop.keyTime(k) - t) <= frameEps(comp) ? k : -1;
    }
    function allKeys(prop) {
        var out = [];
        for (var i = 1; i <= prop.numKeys; i++) { out.push(i); }
        return out;
    }
    /** key selection -> ascending 1-based indexes. sel: undefined|"all"|"selected"|n|[n..]|{start,end}|{times:[...]} */
    function selectKeys(comp, prop, sel, allowEmpty) {
        var n = prop.numKeys, out = [], i;
        if (n < 1) {
            if (allowEmpty) { return out; }
            AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no keyframes.");
        }
        if (sel === undefined || sel === null || sel === "all") { out = allKeys(prop); }
        else if (sel === "selected") { out = prop.selectedKeys.slice(0); }
        else if (typeof sel === "number") { out = [sel]; }
        else if (AEMCP.u.isArray(sel)) { out = sel.slice(0); }
        else if (typeof sel === "object") {
            if (sel.times) {
                for (i = 0; i < sel.times.length; i++) {
                    var k = keyAt(prop, AEMCP.time(comp, sel.times[i]), comp);
                    if (k < 0) { AEMCP.fail("No keyframe at time " + sel.times[i] + " on '" + AEMCP.propPath(prop) + "'."); }
                    out.push(k);
                }
            } else {
                var a = sel.start === undefined ? -1e9 : AEMCP.time(comp, sel.start) - frameEps(comp);
                var b = sel.end === undefined ? 1e9 : AEMCP.time(comp, sel.end) + frameEps(comp);
                for (i = 1; i <= n; i++) { var kt = prop.keyTime(i); if (kt >= a && kt <= b) { out.push(i); } }
            }
        } else { AEMCP.fail("Bad 'keys' selection. Use 'all', 'selected', an index, an array of indexes, {start,end} or {times:[...]}."); }
        for (i = 0; i < out.length; i++) {
            out[i] = Number(out[i]);
            if (!(out[i] >= 1 && out[i] <= n)) { AEMCP.fail("Keyframe index " + out[i] + " out of range (property has " + n + " keys)."); }
        }
        out.sort(function (x, y) { return x - y; });
        var uniq = [];
        for (i = 0; i < out.length; i++) { if (!uniq.length || uniq[uniq.length - 1] !== out[i]) { uniq.push(out[i]); } }
        if (!uniq.length && !allowEmpty) { AEMCP.fail("The key selection matched no keyframes on '" + AEMCP.propPath(prop) + "' (it has " + n + ")."); }
        return uniq;
    }

    /** Full attribute snapshot of key k (used to move/copy keys). */
    function captureKey(prop, k) {
        var a = { time: prop.keyTime(k), value: prop.keyValue(k),
            inType: prop.keyInInterpolationType(k), outType: prop.keyOutInterpolationType(k) };
        try { a.inEase = prop.keyInTemporalEase(k); a.outEase = prop.keyOutTemporalEase(k); } catch (e1) {}
        try { a.tCont = prop.keyTemporalContinuous(k); a.tAuto = prop.keyTemporalAutoBezier(k); } catch (e2) {}
        if (prop.isSpatial) {
            try {
                a.inTan = prop.keyInSpatialTangent(k); a.outTan = prop.keyOutSpatialTangent(k);
                a.sCont = prop.keySpatialContinuous(k); a.sAuto = prop.keySpatialAutoBezier(k); a.roving = prop.keyRoving(k);
            } catch (e3) {}
        }
        try { a.label = prop.keyLabel(k); } catch (e4) {}
        try { a.selected = prop.keySelected(k); } catch (e5) {}
        return a;
    }
    /** Re-apply a snapshot onto key k. speedScale multiplies ease speeds (time stretching). */
    function restoreKey(prop, k, a, speedScale) {
        try { prop.setInterpolationTypeAtKey(k, a.inType, a.outType); } catch (e1) {}
        if (a.inEase && a.outEase) {
            try {
                var sc = speedScale === undefined ? 1 : speedScale;
                var ie = [], oe = [], i;
                for (i = 0; i < a.inEase.length; i++) { ie.push(new KeyframeEase(a.inEase[i].speed * sc, a.inEase[i].influence)); }
                for (i = 0; i < a.outEase.length; i++) { oe.push(new KeyframeEase(a.outEase[i].speed * sc, a.outEase[i].influence)); }
                prop.setTemporalEaseAtKey(k, ie, oe);
            } catch (e2) {}
        }
        try { prop.setTemporalContinuousAtKey(k, !!a.tCont); prop.setTemporalAutoBezierAtKey(k, !!a.tAuto); } catch (e3) {}
        if (prop.isSpatial && a.inTan) {
            try { prop.setSpatialContinuousAtKey(k, !!a.sCont); prop.setSpatialAutoBezierAtKey(k, !!a.sAuto); } catch (e4) {}
            if (!a.sAuto) { try { prop.setSpatialTangentsAtKey(k, a.inTan, a.outTan); } catch (e5) {} }
        }
        if (a.label !== undefined) { try { prop.setLabelAtKey(k, a.label); } catch (e6) {} }
        if (a.selected !== undefined) { try { prop.setSelectedAtKey(k, !!a.selected); } catch (e7) {} }
    }
    /** Roving can only be set once all keys exist (first/last keys can't rove). */
    function restoreRoving(prop, comp, snaps) {
        for (var i = 0; i < snaps.length; i++) {
            if (snaps[i].roving) {
                var k = keyAt(prop, snaps[i].newTime, comp);
                if (k > 0) { try { prop.setRovingAtKey(k, true); } catch (e) {} }
            }
        }
    }
    /** Move keys idxs to new times timeFn(oldTime). Keys landing on an existing key replace it. Returns new indexes. */
    function moveKeys(comp, prop, idxs, timeFn, speedScale) {
        var snaps = AEMCP.u.map(idxs, function (k) { return captureKey(prop, k); }), i;
        for (i = 0; i < snaps.length; i++) { snaps[i].newTime = timeFn(snaps[i].time); }
        for (i = idxs.length - 1; i >= 0; i--) { prop.removeKey(idxs[i]); }
        for (i = 0; i < snaps.length; i++) {
            prop.setValueAtTime(snaps[i].newTime, snaps[i].value);
            var k = keyAt(prop, snaps[i].newTime, comp);
            if (k > 0) { restoreKey(prop, k, snaps[i], speedScale); }
        }
        restoreRoving(prop, comp, snaps);
        return AEMCP.u.map(snaps, function (s) { return keyAt(prop, s.newTime, comp); });
    }

    /** Apply an ease / interpolation preset to key k. */
    function applyPreset(prop, k, name) {
        var n = AEMCP.u.norm(name), dims;
        if (n === "linear") { checkInterp(prop, KIT.LINEAR); prop.setInterpolationTypeAtKey(k, KIT.LINEAR, KIT.LINEAR); return; }
        if (n === "hold") { checkInterp(prop, KIT.HOLD); prop.setInterpolationTypeAtKey(k, KIT.HOLD, KIT.HOLD); return; }
        checkInterp(prop, KIT.BEZIER);
        dims = prop.keyInTemporalEase(k).length;
        if (n === "bezier") { prop.setInterpolationTypeAtKey(k, KIT.BEZIER, KIT.BEZIER); return; }
        if (n === "autobezier") {
            prop.setInterpolationTypeAtKey(k, KIT.BEZIER, KIT.BEZIER);
            prop.setTemporalContinuousAtKey(k, true); prop.setTemporalAutoBezierAtKey(k, true); return;
        }
        if (n === "continuousbezier") {
            prop.setInterpolationTypeAtKey(k, KIT.BEZIER, KIT.BEZIER);
            prop.setTemporalAutoBezierAtKey(k, false); prop.setTemporalContinuousAtKey(k, true); return;
        }
        var ease = mkEase(dims, 0, EASE_INFL);
        try { prop.setTemporalAutoBezierAtKey(k, false); prop.setTemporalContinuousAtKey(k, false); } catch (e) {}
        if (n === "easyease") {
            prop.setInterpolationTypeAtKey(k, KIT.BEZIER, KIT.BEZIER);
            prop.setTemporalEaseAtKey(k, ease, ease); return;
        }
        if (n === "easyeasein") {
            prop.setInterpolationTypeAtKey(k, KIT.BEZIER, prop.keyOutInterpolationType(k));
            prop.setTemporalEaseAtKey(k, ease, prop.keyOutTemporalEase(k)); return;
        }
        if (n === "easyeaseout") {
            prop.setInterpolationTypeAtKey(k, prop.keyInInterpolationType(k), KIT.BEZIER);
            prop.setTemporalEaseAtKey(k, prop.keyInTemporalEase(k), ease); return;
        }
        AEMCP.fail("Unknown ease preset '" + name + "'. Valid: linear, bezier, hold, easy_ease, easy_ease_in, easy_ease_out, auto_bezier, continuous_bezier.");
    }

    /** Set keys [[time, aeValue, preset?], ...] and apply ease (per-key preset or default). Returns key times. */
    function addKeys(comp, prop, pairs, ease) {
        requireAnimatable(prop);
        var i, times = [];
        for (i = 0; i < pairs.length; i++) { prop.setValueAtTime(pairs[i][0], pairs[i][1]); times.push(pairs[i][0]); }
        for (i = 0; i < pairs.length; i++) {
            var e = pairs[i][2] || ease;
            if (e) {
                var k = keyAt(prop, pairs[i][0], comp);
                if (k > 0) { applyPreset(prop, k, e); }
            }
        }
        return { property: AEMCP.propPath(prop), keyTimes: AEMCP.u.map(times, rt) };
    }

    function keyBrief(prop, k) {
        var o = { index: k, time: rt(prop.keyTime(k)) };
        var t = prop.propertyValueType;
        if (t !== PropertyValueType.SHAPE && t !== PropertyValueType.TEXT_DOCUMENT && t !== PropertyValueType.MARKER) {
            try { o.value = jv(prop.keyValue(k)); } catch (e) {}
        }
        o.interp = interpName(prop.keyInInterpolationType(k)) + "/" + interpName(prop.keyOutInterpolationType(k));
        return o;
    }
    /** compact result after keyframe edits */
    function keysResult(prop, extra, limit) {
        var o = { property: AEMCP.propPath(prop), matchName: prop.matchName, numKeys: prop.numKeys, keys: [] };
        var lim = limit || 50;
        for (var k = 1; k <= prop.numKeys && k <= lim; k++) { o.keys.push(keyBrief(prop, k)); }
        if (prop.numKeys > lim) { o.truncated = true; }
        if (extra) { AEMCP.u.extend(o, extra); }
        return o;
    }
    function exprInfo(prop) {
        var o = { property: AEMCP.propPath(prop), matchName: prop.matchName, expression: prop.expression,
            expressionEnabled: prop.expressionEnabled, expressionError: null };
        try { if (prop.expressionError) { o.expressionError = prop.expressionError; } } catch (e) {}
        return o;
    }
    /** set an expression, force evaluation, report the error AE gives back */
    function setExpr(comp, prop, code, enabled) {
        if (!prop.canSetExpression) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' cannot have an expression."); }
        prop.expression = String(code);
        if (enabled !== undefined && code !== "") { prop.expressionEnabled = !!enabled; }
        try { prop.valueAtTime(comp.time, false); } catch (e) {}
        return exprInfo(prop);
    }

    /* ---------- position helpers (handle separated dimensions) */
    function posParts(L) {
        var pos = L.property("ADBE Transform Group").property("ADBE Position");
        if (pos.dimensionsSeparated) {
            var parts = [pos.getSeparationFollower(0), pos.getSeparationFollower(1)];
            if (L.threeDLayer) { parts.push(pos.getSeparationFollower(2)); }
            return { sep: true, parts: parts, pos: pos };
        }
        return { sep: false, pos: pos };
    }
    function posAt(pp, t) {
        if (!pp.sep) { return pp.pos.valueAtTime(t, true).slice(0); }
        return AEMCP.u.map(pp.parts, function (p) { return p.valueAtTime(t, true); });
    }
    /** keys = [[t, vec, preset?]] -> created entries */
    function keyPos(comp, pp, keys, ease) {
        if (!pp.sep) { return [addKeys(comp, pp.pos, keys, ease)]; }
        var out = [];
        for (var d = 0; d < pp.parts.length; d++) {
            var changed = false, pairs = [], i;
            for (i = 0; i < keys.length; i++) {
                pairs.push([keys[i][0], keys[i][1][d], keys[i][2]]);
                if (i > 0 && keys[i][1][d] !== keys[0][1][d]) { changed = true; }
            }
            if (changed) { out.push(addKeys(comp, pp.parts[d], pairs, ease)); }
        }
        return out;
    }
    function vadd(a, b) { var o = []; for (var i = 0; i < a.length; i++) { o.push(a[i] + (b[i] || 0)); } return o; }
    function vmul(a, s) { var o = []; for (var i = 0; i < a.length; i++) { o.push(a[i] * s); } return o; }

    /* ---------- property walkers */
    function walkLeaves(group, fn) {
        var n = 0;
        try { n = group.numProperties; } catch (e0) { return; }
        for (var i = 1; i <= n; i++) {
            var p;
            try { p = group.property(i); } catch (e1) { continue; }
            if (!p) { continue; }
            if (p.propertyType === PropertyType.PROPERTY) { fn(p); }
            else { walkLeaves(p, fn); }
        }
    }

    /* ---------- expression references (pick-whip style) */
    var TRANSFORM_EXPR = { "ADBE Anchor Point": "anchorPoint", "ADBE Position": "position", "ADBE Scale": "scale",
        "ADBE Rotate Z": "rotation", "ADBE Opacity": "opacity", "ADBE Position_0": "xPosition", "ADBE Position_1": "yPosition",
        "ADBE Position_2": "zPosition", "ADBE Orientation": "orientation", "ADBE Rotate X": "xRotation", "ADBE Rotate Y": "yRotation" };
    function exprRef(prop, layer, srcComp, targetComp) {
        var s = (srcComp === targetComp ? "thisComp" : "comp(" + q(srcComp.name) + ")") + ".layer(" + q(layer.name) + ")";
        var chain = [], p = prop, i = 0;
        while (p && p.parentProperty) { chain.unshift(p); p = p.parentProperty; }
        if (chain.length === 2 && chain[0].matchName === "ADBE Transform Group" && TRANSFORM_EXPR[chain[1].matchName]) {
            return s + ".transform." + TRANSFORM_EXPR[chain[1].matchName];
        }
        if (chain.length >= 2 && chain[0].matchName === "ADBE Effect Parade") { s += ".effect(" + q(chain[1].name) + ")"; i = 2; }
        else if (chain.length >= 2 && chain[0].matchName === "ADBE Mask Parade") { s += ".mask(" + q(chain[1].name) + ")"; i = 2; }
        else if (chain.length === 2 && chain[0].matchName === "ADBE Text Properties" && chain[1].matchName === "ADBE Text Document") {
            return s + ".text.sourceText";
        }
        for (; i < chain.length; i++) {
            var c = chain[i];
            var indexed = c.parentProperty && c.parentProperty.propertyType === PropertyType.INDEXED_GROUP;
            s += "(" + q(indexed ? c.name : c.matchName) + ")";
        }
        return s;
    }

    /* ============================================================ properties */

    AEMCP.register("get_property", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var t = AEMCP.time(comp, args.time);
        var o = AEMCP.describeProp(prop, false);
        o.layer = { index: r.layer.index, name: r.layer.name };
        o.time = rt(t);
        o.isSpatial = prop.isSpatial;
        o.isTimeVarying = prop.isTimeVarying;
        try { o.isModified = prop.isModified; } catch (e0) {}
        if (prop.propertyValueType !== PropertyValueType.NO_VALUE) {
            try { o.value = jv(prop.valueAtTime(t, false)); } catch (e1) { o.valueError = String(e1); }
            if (hasExpr(prop)) { try { o.preExpressionValue = jv(prop.valueAtTime(t, true)); } catch (e2) {} }
            o.dimensions = valueDims(prop);
        }
        if (prop.numKeys > 0) {
            o.keyTimes = [];
            for (var k = 1; k <= prop.numKeys && k <= 100; k++) { o.keyTimes.push(rt(prop.keyTime(k))); }
        }
        try { if (prop.isSeparationLeader) { o.isSeparationLeader = true; } } catch (e3) {}
        return o;
    }, { undo: false });

    AEMCP.register("set_property", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        if (args.value === undefined) { AEMCP.fail("'value' is required."); }
        if (prop.propertyValueType === PropertyValueType.NO_VALUE) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no value (it is a button/group-like parameter)."); }
        if (prop.dimensionsSeparated) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has separated dimensions; set 'X Position' / 'Y Position' instead."); }
        var v = AEMCP.fromJSONValue(prop, args.value), mode;
        if (args.atTime !== undefined && args.atTime !== null) {
            var t = AEMCP.time(comp, args.atTime);
            prop.setValueAtTime(t, v);
            mode = "keyframe at " + rt(t) + "s";
        } else if (prop.numKeys > 0) {
            AEMCP.fail("'" + AEMCP.propPath(prop) + "' has " + prop.numKeys + " keyframes, so a static value cannot be set. " +
                "Pass atTime to set/add a keyframe at that time, or remove_keyframes first.");
        } else {
            prop.setValue(v);
            mode = "static";
        }
        var o = AEMCP.describeProp(prop, true);
        o.mode = mode;
        if (hasExpr(prop) && prop.expressionEnabled) { o.note = "This property has an enabled expression, which may override the value you set."; }
        return o;
    });

    /** X/Y/Z Position while Position is not separated (hidden in the UI) */
    function inactiveFollower(p) {
        try { return p.isSeparationFollower && !p.separationLeader.dimensionsSeparated; } catch (e) { return false; }
    }
    /** compact property description for trees */
    function briefProp(p, withValue) {
        var o = { name: p.name, matchName: p.matchName, path: AEMCP.propPath(p) };
        if (!AEMCP.isLeaf(p)) { o.group = AEMCP.enumName(PropertyType, p.propertyType); o.numProperties = p.numProperties; return o; }
        o.type = AEMCP.valueTypeName(p);
        if (!p.canVaryOverTime) { o.animatable = false; }
        if (p.numKeys > 0) { o.numKeys = p.numKeys; }
        if (hasExpr(p)) { o.expression = p.expression; if (!p.expressionEnabled) { o.expressionEnabled = false; } }
        try { if (p.dimensionsSeparated) { o.dimensionsSeparated = true; } } catch (e0) {}
        if (withValue && p.propertyValueType !== PropertyValueType.NO_VALUE) { try { o.value = jv(p.value); } catch (e1) {} }
        return o;
    }
    function treeOf(group, depth, opts) {
        var out = [];
        if (depth <= 0) { return out; }
        var n = 0;
        try { n = group.numProperties; } catch (e0) { return out; }
        for (var i = 1; i <= n; i++) {
            var p, d;
            try { p = group.property(i); d = briefProp(p, opts.values); } catch (e1) { continue; }
            if (AEMCP.isLeaf(p)) {
                if (inactiveFollower(p)) { continue; }
                if (opts.animated && !(p.numKeys > 0 || hasExpr(p))) { continue; }
                if (opts.modified) {
                    var m = false;
                    try { m = p.isModified && p.propertyValueType !== PropertyValueType.NO_VALUE; } catch (e2) {}
                    if (!m) { continue; }
                }
                out.push(d);
            } else {
                if (depth > 1) { d.children = treeOf(p, depth - 1, opts); }
                if ((opts.animated || opts.modified) && !(d.children && d.children.length)) { continue; }
                out.push(d);
            }
        }
        return out;
    }
    AEMCP.register("list_properties", function (args) {
        var r = resolveLayer(args), group = r.layer;
        if (args.path) {
            group = AEMCP.getProp(r.layer, args.path);
            if (AEMCP.isLeaf(group)) { return { layer: r.layer.name, property: AEMCP.describeProp(group, true) }; }
        }
        var filt = !!(args.onlyAnimated || args.onlyModified);
        var depth = num(args.depth, filt ? 8 : 2);
        var opts = { values: !!args.includeValues, animated: !!args.onlyAnimated, modified: !!args.onlyModified, full: false };
        return { layer: { index: r.layer.index, name: r.layer.name }, root: group === r.layer ? "(layer)" : AEMCP.propPath(group),
            depth: depth, properties: treeOf(group, depth, opts) };
    }, { undo: false });

    AEMCP.register("sample_property", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp, times = [], i;
        if (args.times) { for (i = 0; i < args.times.length; i++) { times.push(AEMCP.time(comp, args.times[i])); } }
        else {
            var a = args.startTime === undefined ? 0 : AEMCP.time(comp, args.startTime);
            var b = args.endTime === undefined ? comp.duration : AEMCP.time(comp, args.endTime);
            var count = num(args.samples, 10);
            if (count < 2) { count = 2; }
            for (i = 0; i < count; i++) { times.push(a + (b - a) * i / (count - 1)); }
        }
        if (times.length > 500) { AEMCP.fail("At most 500 samples per call."); }
        var pre = !!args.preExpression;
        var out = AEMCP.u.map(times, function (t) { return { time: rt(t), value: jv(prop.valueAtTime(t, pre)) }; });
        return { property: AEMCP.propPath(prop), preExpression: pre, samples: out };
    }, { undo: false });

    /* ============================================================ keyframes */

    AEMCP.register("add_keyframes", function (args) {
        var r = resolve(args), prop = requireAnimatable(r.prop), comp = r.comp, i;
        var keys = args.keys;
        if (!keys || !keys.length) { AEMCP.fail("'keys' must be a non-empty array of {time, value}."); }
        var times = [], vals = [];
        for (i = 0; i < keys.length; i++) {
            if (keys[i].time === undefined || keys[i].value === undefined) { AEMCP.fail("Key " + i + " needs both 'time' and 'value'."); }
            times.push(AEMCP.time(comp, keys[i].time));
            vals.push(AEMCP.fromJSONValue(prop, keys[i].value));
        }
        var plain = true;
        for (i = 0; i < keys.length; i++) { if (keys[i].interpolation || keys[i].easeIn || keys[i].easeOut || args.interpolation) { plain = false; } }
        if (plain && keys.length > 1 && prop.propertyValueType !== PropertyValueType.TEXT_DOCUMENT) {
            prop.setValuesAtTimes(times, vals);
        } else {
            for (i = 0; i < keys.length; i++) { prop.setValueAtTime(times[i], vals[i]); }
        }
        var idx = [];
        for (i = 0; i < keys.length; i++) {
            var k = keyAt(prop, times[i], comp);
            idx.push(k);
            var pre = keys[i].interpolation || args.interpolation;
            if (pre) { applyPreset(prop, k, pre); }
            if (keys[i].easeIn || keys[i].easeOut) {
                checkInterp(prop, KIT.BEZIER);
                var dims = prop.keyInTemporalEase(k).length;
                var ie = keys[i].easeIn ? mkEase(dims, keys[i].easeIn.speed, keys[i].easeIn.influence) : prop.keyInTemporalEase(k);
                var oe = keys[i].easeOut ? mkEase(dims, keys[i].easeOut.speed, keys[i].easeOut.influence) : prop.keyOutTemporalEase(k);
                prop.setInterpolationTypeAtKey(k, keys[i].easeIn ? KIT.BEZIER : prop.keyInInterpolationType(k),
                    keys[i].easeOut ? KIT.BEZIER : prop.keyOutInterpolationType(k));
                prop.setTemporalEaseAtKey(k, ie, oe);
            }
        }
        // indexes shift as keys are added: report final indexes
        idx = AEMCP.u.map(times, function (t) { return keyAt(prop, t, comp); });
        return keysResult(prop, { addedIndexes: idx });
    });

    AEMCP.register("get_keyframes", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var sel = selectKeys(comp, prop, args.keys, true);
        var lim = num(args.limit, 200), out = [];
        for (var i = 0; i < sel.length && i < lim; i++) {
            var k = sel[i];
            var o = { index: k, time: rt(prop.keyTime(k)), value: jv(prop.keyValue(k)),
                inInterpolation: interpName(prop.keyInInterpolationType(k)), outInterpolation: interpName(prop.keyOutInterpolationType(k)) };
            try { o.inEase = easeToJSON(prop.keyInTemporalEase(k)); o.outEase = easeToJSON(prop.keyOutTemporalEase(k)); } catch (e1) {}
            try { o.temporalContinuous = prop.keyTemporalContinuous(k); o.temporalAutoBezier = prop.keyTemporalAutoBezier(k); } catch (e2) {}
            if (prop.isSpatial) {
                try {
                    o.inSpatialTangent = jv(prop.keyInSpatialTangent(k)); o.outSpatialTangent = jv(prop.keyOutSpatialTangent(k));
                    o.spatialContinuous = prop.keySpatialContinuous(k); o.spatialAutoBezier = prop.keySpatialAutoBezier(k);
                    o.roving = prop.keyRoving(k);
                } catch (e3) {}
            }
            try { o.selected = prop.keySelected(k); } catch (e4) {}
            try { o.label = prop.keyLabel(k); } catch (e5) {}
            out.push(o);
        }
        var res = { property: AEMCP.propPath(prop), matchName: prop.matchName, valueType: AEMCP.valueTypeName(prop),
            isSpatial: prop.isSpatial, numKeys: prop.numKeys, keyframes: out };
        if (sel.length > lim) { res.truncated = true; }
        if (hasExpr(prop)) { res.expression = prop.expression; }
        return res;
    }, { undo: false });

    function keyRef(comp, prop, args) {
        if (args.index !== undefined && args.index !== null) {
            var k = Number(args.index);
            if (!(k >= 1 && k <= prop.numKeys)) { AEMCP.fail("Keyframe index " + k + " out of range (property has " + prop.numKeys + " keys)."); }
            return k;
        }
        if (args.time !== undefined && args.time !== null) {
            var kt = keyAt(prop, AEMCP.time(comp, args.time), comp);
            if (kt < 0) { AEMCP.fail("No keyframe at time " + args.time + " on '" + AEMCP.propPath(prop) + "'. Use get_keyframes to list them."); }
            return kt;
        }
        AEMCP.fail("Pass 'index' (1-based) or 'time' to pick the keyframe.");
    }

    AEMCP.register("update_keyframe", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        if (prop.numKeys < 1) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no keyframes."); }
        var k = keyRef(comp, prop, args), changed = [];
        if (args.value !== undefined) { prop.setValueAtKey(k, AEMCP.fromJSONValue(prop, args.value)); changed.push("value"); }
        if (args.newTime !== undefined && args.newTime !== null) {
            var nt = AEMCP.time(comp, args.newTime);
            k = moveKeys(comp, prop, [k], function () { return nt; })[0];
            changed.push("time");
        }
        if (args.interpolation) { applyPreset(prop, k, args.interpolation); changed.push("interpolation"); }
        if (args.selected !== undefined) { prop.setSelectedAtKey(k, !!args.selected); changed.push("selected"); }
        if (!changed.length) { AEMCP.fail("Nothing to change: pass value, newTime, interpolation or selected."); }
        return keysResult(prop, { updatedIndex: k, changed: changed });
    });

    AEMCP.register("remove_keyframes", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var sel = selectKeys(comp, prop, args.keys, true);
        for (var i = sel.length - 1; i >= 0; i--) { prop.removeKey(sel[i]); }
        return keysResult(prop, { removed: sel.length });
    });

    AEMCP.register("set_keyframe_interpolation", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var sel = selectKeys(comp, prop, args.keys);
        if (!args.inType && !args.outType) { AEMCP.fail("Pass inType and/or outType (linear, bezier, hold)."); }
        for (var i = 0; i < sel.length; i++) {
            var k = sel[i];
            var it = args.inType ? interpValue(args.inType) : prop.keyInInterpolationType(k);
            var ot = args.outType ? interpValue(args.outType) : (args.inType ? it : prop.keyOutInterpolationType(k));
            checkInterp(prop, it); checkInterp(prop, ot);
            prop.setInterpolationTypeAtKey(k, it, ot);
        }
        return keysResult(prop, { changed: sel.length });
    });

    AEMCP.register("set_keyframe_ease", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var sel = selectKeys(comp, prop, args.keys), i, k;
        var custom = args.inInfluence !== undefined || args.inSpeed !== undefined || args.outInfluence !== undefined || args.outSpeed !== undefined;
        if (!args.preset && !custom) { AEMCP.fail("Pass a preset (easy_ease, easy_ease_in, easy_ease_out, linear) or custom inInfluence/inSpeed/outInfluence/outSpeed."); }
        for (i = 0; i < sel.length; i++) {
            k = sel[i];
            if (args.preset) { applyPreset(prop, k, args.preset); }
            if (custom) {
                checkInterp(prop, KIT.BEZIER);
                var dims = prop.keyInTemporalEase(k).length;
                var doIn = args.inInfluence !== undefined || args.inSpeed !== undefined;
                var doOut = args.outInfluence !== undefined || args.outSpeed !== undefined;
                var ie = doIn ? mkEase(dims, args.inSpeed, args.inInfluence) : prop.keyInTemporalEase(k);
                var oe = doOut ? mkEase(dims, args.outSpeed, args.outInfluence) : prop.keyOutTemporalEase(k);
                try { prop.setTemporalAutoBezierAtKey(k, false); } catch (e) {}
                prop.setInterpolationTypeAtKey(k, doIn ? KIT.BEZIER : prop.keyInInterpolationType(k), doOut ? KIT.BEZIER : prop.keyOutInterpolationType(k));
                prop.setTemporalEaseAtKey(k, ie, oe);
            }
        }
        var res = keysResult(prop, { changed: sel.length });
        res.eases = AEMCP.u.map(sel, function (kk) {
            return { index: kk, inEase: easeToJSON(prop.keyInTemporalEase(kk)), outEase: easeToJSON(prop.keyOutTemporalEase(kk)) };
        });
        return res;
    });

    AEMCP.register("set_spatial_interpolation", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        if (!prop.isSpatial) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' is not a spatial property (spatial = Position, Anchor Point, effect points)."); }
        var sel = selectKeys(comp, prop, args.keys), i, k, warn = [];
        for (i = 0; i < sel.length; i++) {
            k = sel[i];
            if (args.type) {
                var t = AEMCP.u.norm(args.type);
                if (t === "linear") {
                    prop.setSpatialAutoBezierAtKey(k, false); prop.setSpatialContinuousAtKey(k, false);
                    var z = prop.keyInSpatialTangent(k).length, zero = [];
                    for (var d = 0; d < z; d++) { zero.push(0); }
                    prop.setSpatialTangentsAtKey(k, zero, zero);
                } else if (t === "autobezier") { prop.setSpatialContinuousAtKey(k, true); prop.setSpatialAutoBezierAtKey(k, true); }
                else if (t === "continuous" || t === "continuousbezier") { prop.setSpatialAutoBezierAtKey(k, false); prop.setSpatialContinuousAtKey(k, true); }
                else if (t === "bezier") { prop.setSpatialAutoBezierAtKey(k, false); prop.setSpatialContinuousAtKey(k, false); }
                else { AEMCP.fail("Unknown spatial type '" + args.type + "'. Valid: linear, bezier, auto_bezier, continuous."); }
            }
            if (args.continuous !== undefined) { prop.setSpatialContinuousAtKey(k, !!args.continuous); }
            if (args.autoBezier !== undefined) { prop.setSpatialAutoBezierAtKey(k, !!args.autoBezier); }
            if (args.inTangent || args.outTangent) {
                prop.setSpatialAutoBezierAtKey(k, false);
                var it = args.inTangent || prop.keyInSpatialTangent(k), ot = args.outTangent || prop.keyOutSpatialTangent(k);
                var dims = prop.keyInSpatialTangent(k).length;
                it = it.slice(0); ot = ot.slice(0);
                while (it.length < dims) { it.push(0); } while (ot.length < dims) { ot.push(0); }
                prop.setSpatialTangentsAtKey(k, it, ot);
            }
            if (args.roving !== undefined) {
                try { prop.setRovingAtKey(k, !!args.roving); }
                catch (e) { warn.push("key " + k + ": roving not allowed (first/last keys cannot rove)"); }
            }
        }
        var res = keysResult(prop, { changed: sel.length });
        res.spatial = AEMCP.u.map(sel, function (kk) {
            return { index: kk, inTangent: jv(prop.keyInSpatialTangent(kk)), outTangent: jv(prop.keyOutSpatialTangent(kk)),
                continuous: prop.keySpatialContinuous(kk), autoBezier: prop.keySpatialAutoBezier(kk), roving: prop.keyRoving(kk) };
        });
        if (warn.length) { res.warnings = warn; }
        return res;
    });

    AEMCP.register("shift_keyframes", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        if (args.offset === undefined) { AEMCP.fail("'offset' is required (seconds, or '12f' / '-12f')."); }
        var off = AEMCP.time(comp, args.offset);
        var sel = selectKeys(comp, prop, args.keys);
        var idx = moveKeys(comp, prop, sel, function (t) { return t + off; });
        return keysResult(prop, { shifted: sel.length, offset: rt(off), newIndexes: idx });
    });

    AEMCP.register("scale_keyframe_timing", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp;
        var f = Number(args.factor);
        if (!(f > 0)) { AEMCP.fail("'factor' must be > 0 (2 = twice as long, 0.5 = twice as fast)."); }
        var sel = selectKeys(comp, prop, args.keys);
        var pivot = (args.pivot === undefined || args.pivot === null) ? prop.keyTime(sel[0]) : AEMCP.time(comp, args.pivot);
        var idx = moveKeys(comp, prop, sel, function (t) { return pivot + (t - pivot) * f; }, 1 / f);
        return keysResult(prop, { scaled: sel.length, factor: f, pivot: rt(pivot), newIndexes: idx });
    });

    AEMCP.register("copy_keyframes", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp, i;
        var sel = selectKeys(comp, prop, args.keys);
        var snaps = AEMCP.u.map(sel, function (k) { return captureKey(prop, k); });
        var off = 0;
        if (args.pasteAt !== undefined && args.pasteAt !== null) { off = AEMCP.time(comp, args.pasteAt) - snaps[0].time; }
        else if (args.timeOffset !== undefined) { off = AEMCP.time(comp, args.timeOffset); }
        for (i = 0; i < snaps.length; i++) { snaps[i].newTime = snaps[i].time + off; }
        var tcomp = (args.targetComp !== undefined && args.targetComp !== null) ? AEMCP.getComp(args.targetComp) : comp;
        var targets = AEMCP.getLayers(tcomp, args.targetLayers);
        var tpath = args.targetProperty || args.property, out = [];
        for (var j = 0; j < targets.length; j++) {
            var tp = requireAnimatable(requireLeaf(AEMCP.getProp(targets[j], tpath)));
            if (tp === prop) { /* same property: still fine, snaps were taken first */ }
            if (tp.propertyValueType !== prop.propertyValueType) {
                AEMCP.fail("Target '" + targets[j].name + "/" + AEMCP.propPath(tp) + "' has value type " + AEMCP.valueTypeName(tp) +
                    ", source is " + AEMCP.valueTypeName(prop) + ".");
            }
            if (args.replace) { while (tp.numKeys > 0) { tp.removeKey(1); } }
            for (i = 0; i < snaps.length; i++) {
                tp.setValueAtTime(snaps[i].newTime, snaps[i].value);
                var k = keyAt(tp, snaps[i].newTime, tcomp);
                if (k > 0) { restoreKey(tp, k, snaps[i]); }
            }
            restoreRoving(tp, tcomp, snaps);
            if (args.copyExpression && hasExpr(prop)) { tp.expression = prop.expression; }
            out.push({ layer: { index: targets[j].index, name: targets[j].name }, property: AEMCP.propPath(tp), numKeys: tp.numKeys });
        }
        return { source: { layer: r.layer.name, property: AEMCP.propPath(prop) }, copied: snaps.length, timeOffset: rt(off),
            targetComp: tcomp.name, targets: out };
    });

    AEMCP.register("animate_property", function (args) {
        var r = resolve(args), prop = requireAnimatable(r.prop), comp = r.comp;
        if (args.to === undefined) { AEMCP.fail("'to' (end value) is required."); }
        var t0 = args.startTime === undefined ? comp.time : AEMCP.time(comp, args.startTime);
        var t1 = args.endTime !== undefined ? AEMCP.time(comp, args.endTime) : t0 + num(args.duration, 1);
        if (!(t1 > t0)) { AEMCP.fail("endTime must be after startTime."); }
        var from = args.from === undefined ? prop.valueAtTime(t0, true) : AEMCP.fromJSONValue(prop, args.from);
        var to = AEMCP.fromJSONValue(prop, args.to);
        var ease = args.ease || "easy_ease";
        if (!prop.isInterpolationTypeValid(KIT.BEZIER) && !args.ease) { ease = "hold"; }
        var made = addKeys(comp, prop, [[t0, from], [t1, to]], ease);
        return keysResult(prop, { created: made, ease: ease });
    });

    /* ============================================================ quick_animate presets */
    function nonZero(v, fallback) {
        if (AEMCP.u.isArray(v)) { for (var i = 0; i < v.length; i++) { if (v[i] !== 0) { return v; } } return fallback; }
        return v === 0 ? fallback : v;
    }
    function quickOne(comp, L, args) {
        var preset = AEMCP.u.norm(args.preset), created = [];
        var tg = L.property("ADBE Transform Group");
        var isOut = preset === "fadeout" || preset === "slideout";
        var defDur = { spin: 1, bounce: 1, pulse: 0.6, wiggleposition: 0 };
        var d = num(args.duration, defDur[preset] !== undefined ? defDur[preset] : 0.5);
        if (preset !== "wiggleposition" && !(d > 0)) { AEMCP.fail("'duration' must be > 0."); }
        var s = (args.start !== undefined && args.start !== null) ? AEMCP.time(comp, args.start) : (isOut ? L.outPoint - d : L.inPoint);
        var e = s + d, ease = args.ease;
        var dir = AEMCP.u.norm(args.direction || "left");
        function dirVec(dist, dims) {
            var v = [0, 0]; if (dims > 2) { v.push(0); }
            if (dir === "left") { v[0] = -dist; } else if (dir === "right") { v[0] = dist; }
            else if (dir === "up" || dir === "top") { v[1] = -dist; } else if (dir === "down" || dir === "bottom") { v[1] = dist; }
            else { AEMCP.fail("Unknown direction '" + args.direction + "'. Valid: left, right, up, down."); }
            return v;
        }
        var op = tg.property("ADBE Opacity"), sc = tg.property("ADBE Scale"), rot = tg.property("ADBE Rotate Z"), pp, base, dist, amt;
        if (preset === "fadein") {
            var target = nonZero(op.valueAtTime(e, true), 100);
            created.push(addKeys(comp, op, [[s, 0], [e, target]], ease || "easy_ease"));
        } else if (preset === "fadeout") {
            var from = nonZero(op.valueAtTime(s, true), 100);
            created.push(addKeys(comp, op, [[s, from], [e, 0]], ease || "easy_ease"));
        } else if (preset === "scalepop") {
            base = nonZero(sc.valueAtTime(e, true).slice(0), [100, 100, 100]);
            amt = 1 + num(args.amount, 10) / 100;
            created.push(addKeys(comp, sc, [[s, vmul(base, 0)], [s + d * 0.7, vmul(base, amt)], [e, base]], ease || "easy_ease"));
        } else if (preset === "slidein" || preset === "slideout") {
            pp = posParts(L);
            dist = num(args.distance, (dir === "left" || dir === "right") ? comp.width : comp.height);
            if (preset === "slidein") {
                base = posAt(pp, e);
                created = created.concat(keyPos(comp, pp, [[s, vadd(base, dirVec(dist, base.length))], [e, base]], ease || "easy_ease"));
            } else {
                base = posAt(pp, s);
                created = created.concat(keyPos(comp, pp, [[s, base], [e, vadd(base, dirVec(dist, base.length))]], ease || "easy_ease"));
            }
        } else if (preset === "spin") {
            var r0 = rot.valueAtTime(s, true);
            created.push(addKeys(comp, rot, [[s, r0], [e, r0 + 360 * num(args.turns, 1)]], ease || "linear"));
        } else if (preset === "bounce") {
            pp = posParts(L);
            base = posAt(pp, e);
            dist = num(args.distance, 300);
            var up = function (f) { var v = base.slice(0); v[1] = base[1] - dist * f; return v; };
            var pk = ease || "easy_ease";
            created = created.concat(keyPos(comp, pp, [[s, up(1), pk], [s + d * 0.4, up(0), "linear"], [s + d * 0.6, up(0.3), pk],
                [s + d * 0.76, up(0), "linear"], [s + d * 0.88, up(0.08), pk], [e, up(0), "linear"]], null));
        } else if (preset === "wiggleposition") {
            var fq = num(args.frequency, 2), am = num(args.amount, 30);
            pp = posParts(L);
            var targetsW = pp.sep ? pp.parts : [pp.pos];
            for (var w = 0; w < targetsW.length; w++) {
                var info = setExpr(comp, targetsW[w], "wiggle(" + fq + ", " + am + ")", true);
                created.push({ property: info.property, expression: info.expression, expressionError: info.expressionError });
            }
        } else if (preset === "pulse") {
            base = sc.valueAtTime(s, true).slice(0);
            amt = 1 + num(args.amount, 10) / 100;
            var made = addKeys(comp, sc, [[s, base], [s + d / 2, vmul(base, amt)], [e, base]], ease || "easy_ease");
            if (args.loop !== false) {
                var inf = setExpr(comp, sc, "loopOut(\"cycle\")", true);
                made.expression = inf.expression;
                if (inf.expressionError) { made.expressionError = inf.expressionError; }
            }
            created.push(made);
        } else {
            AEMCP.fail("Unknown preset '" + args.preset + "'. Valid: fade_in, fade_out, scale_pop, slide_in, slide_out, spin, bounce, wiggle_position, pulse.");
        }
        return { layer: { index: L.index, name: L.name }, preset: args.preset, start: rt(s), end: rt(e), created: created };
    }
    AEMCP.register("quick_animate", function (args) {
        var comp = AEMCP.getComp(args.comp);
        if (!args.preset) { AEMCP.fail("'preset' is required."); }
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        var out = [];
        for (var i = 0; i < layers.length; i++) {
            var opts = AEMCP.u.extend({}, args);
            if (args.stagger && args.start !== undefined) { opts.start = AEMCP.time(comp, args.start) + i * Number(args.stagger); }
            else if (args.stagger) { opts.start = (AEMCP.u.norm(args.preset).indexOf("out") > 0 ? layers[i].outPoint - num(args.duration, 0.5) : layers[i].inPoint) + i * Number(args.stagger); }
            out.push(quickOne(comp, layers[i], opts));
        }
        return { comp: comp.name, results: out };
    });

    /* ============================================================ expressions */

    AEMCP.register("set_expression", function (args) {
        var r = resolve(args);
        if (args.expression === undefined || args.expression === null) { AEMCP.fail("'expression' is required (use remove_expression to clear)."); }
        var o = setExpr(r.comp, r.prop, args.expression, args.enabled === undefined ? true : args.enabled);
        o.layer = { index: r.layer.index, name: r.layer.name };
        try { o.valueNow = jv(r.prop.valueAtTime(r.comp.time, false)); } catch (e) {}
        return o;
    });

    AEMCP.register("remove_expression", function (args) {
        var r = resolveLayer(args), removed = [];
        if (args.all) {
            walkLeaves(r.layer, function (p) {
                if (hasExpr(p)) { removed.push(AEMCP.propPath(p)); p.expression = ""; }
            });
        } else {
            if (!args.property) { AEMCP.fail("Pass 'property', or all=true to remove every expression on the layer."); }
            var prop = requireLeaf(AEMCP.getProp(r.layer, args.property));
            if (!hasExpr(prop)) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no expression."); }
            prop.expression = "";
            removed.push(AEMCP.propPath(prop));
        }
        return { layer: { index: r.layer.index, name: r.layer.name }, removed: removed };
    });

    AEMCP.register("enable_expression", function (args) {
        var r = resolve(args), prop = r.prop;
        if (!hasExpr(prop)) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no expression."); }
        prop.expressionEnabled = (args.enabled === undefined || args.enabled === null) ? !prop.expressionEnabled : !!args.enabled;
        try { prop.valueAtTime(r.comp.time, false); } catch (e) {}
        return exprInfo(prop);
    });

    AEMCP.register("get_expressions", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = (args.layers === undefined || args.layers === null) ? (args.layer !== undefined ? AEMCP.getLayers(comp, args.layer) : AEMCP.getLayers(comp, "all")) : AEMCP.getLayers(comp, args.layers);
        var out = [], errors = 0;
        for (var i = 0; i < layers.length; i++) {
            (function (L) {
                walkLeaves(L, function (p) {
                    if (!hasExpr(p)) { return; }
                    if (args.onlyErrors) { try { if (!p.expressionError) { return; } } catch (e0) { return; } }
                    var o = { layer: { index: L.index, name: L.name }, property: AEMCP.propPath(p), matchName: p.matchName,
                        expression: p.expression, enabled: p.expressionEnabled };
                    try { if (p.expressionError) { o.error = p.expressionError; errors++; } } catch (e) {}
                    out.push(o);
                });
            }(layers[i]));
        }
        return { comp: comp.name, layersScanned: layers.length, count: out.length, withErrors: errors, expressions: out };
    }, { undo: false });

    AEMCP.register("set_expressions_bulk", function (args) {
        var comp = AEMCP.getComp(args.comp);
        if (!args.property) { AEMCP.fail("'property' is required."); }
        if (args.expression === undefined) { AEMCP.fail("'expression' is required."); }
        var layers = AEMCP.getLayers(comp, args.layers), out = [], errs = 0;
        for (var i = 0; i < layers.length; i++) {
            var o = { layer: { index: layers[i].index, name: layers[i].name } };
            try {
                var p = requireLeaf(AEMCP.getProp(layers[i], args.property));
                var info = setExpr(comp, p, args.expression, args.enabled === undefined ? true : args.enabled);
                o.property = info.property; o.ok = true;
                if (info.expressionError) { o.expressionError = info.expressionError; errs++; }
            } catch (e) { o.ok = false; o.error = e.aemcp ? e.message : String(e); errs++; }
            out.push(o);
        }
        return { comp: comp.name, count: layers.length, problems: errs, results: out };
    });

    AEMCP.register("add_wiggle", function (args) {
        var r = resolve(args), prop = r.prop;
        var f = num(args.frequency, 2), a = num(args.amplitude, 20);
        var wig = "wiggle(" + f + ", " + a + (args.octaves !== undefined || args.ampMult !== undefined ? ", " + num(args.octaves, 1) + ", " + num(args.ampMult, 0.5) : "") + ")";
        var dims = valueDims(prop), code = "";
        if (args.seed !== undefined) { code += "seedRandom(" + Number(args.seed) + ", false);\n"; }
        var axes = String(args.axes || "all").toLowerCase();
        if (dims === 1 || axes === "all") { code += wig; }
        else {
            var letters = "xyzw", flags = [];
            if (!/[xyzw]/.test(axes)) { AEMCP.fail("'axes' must be 'all' or a combination of x, y, z (e.g. 'x', 'xy')."); }
            for (var i = 0; i < dims; i++) { flags.push(axes.indexOf(letters.charAt(i)) >= 0 ? 1 : 0); }
            // value.length can be smaller than the scripting dimension count (2D layer: Position is [x,y] in expressions)
            code += "var w = " + wig + ";\nvar on = [" + flags.join(", ") + "], out = [];\n" +
                "for (var i = 0; i < value.length; i++) { out.push(on[i] ? w[i] : value[i]); }\nout";
        }
        if (args.startTime !== undefined || args.endTime !== undefined) {
            var c = r.comp, a0 = args.startTime === undefined ? 0 : AEMCP.time(c, args.startTime), a1 = args.endTime === undefined ? 1e6 : AEMCP.time(c, args.endTime);
            code = "if (time < " + a0 + " || time > " + a1 + ") { value } else {\n" + code + "\n}";
        }
        var o = setExpr(r.comp, prop, code, true);
        o.layer = r.layer.name;
        return o;
    });

    AEMCP.register("add_loop", function (args) {
        var r = resolve(args), prop = r.prop;
        var type = AEMCP.u.norm(args.type || "cycle");
        var valid = { cycle: "cycle", pingpong: "pingpong", offset: "offset", "continue": "continue" };
        if (!valid[type]) { AEMCP.fail("Unknown loop type '" + args.type + "'. Valid: cycle, pingpong, offset, continue."); }
        var dir = AEMCP.u.norm(args.direction || "out");
        var nk = num(args.numKeyframes, 0);
        var warn = null;
        if (prop.numKeys < 2 && type !== "continue") { warn = "The property has " + prop.numKeys + " keyframes; loops need at least 2 to do anything."; }
        var argsOut = args.duration !== undefined ? "\"" + valid[type] + "\", " + AEMCP.time(r.comp, args.duration) : "\"" + valid[type] + "\", " + nk;
        var fnOut = args.duration !== undefined ? "loopOutDuration" : "loopOut", fnIn = args.duration !== undefined ? "loopInDuration" : "loopIn";
        var code;
        if (dir === "out") { code = fnOut + "(" + argsOut + ")"; }
        else if (dir === "in") { code = fnIn + "(" + argsOut + ")"; }
        else if (dir === "inout" || dir === "both") {
            code = "(numKeys > 1 && time < key(1).time) ? " + fnIn + "(" + argsOut + ") : " + fnOut + "(" + argsOut + ")";
        } else { AEMCP.fail("Unknown direction '" + args.direction + "'. Valid: out, in, in_out."); }
        var o = setExpr(r.comp, prop, code, true);
        o.layer = r.layer.name;
        if (warn) { o.warning = warn; }
        return o;
    });

    AEMCP.register("link_properties", function (args) {
        var r = resolve(args), target = r.prop, comp = r.comp;
        var scomp = (args.sourceComp !== undefined && args.sourceComp !== null) ? AEMCP.getComp(args.sourceComp) : comp;
        var slayer = AEMCP.getLayer(scomp, args.sourceLayer);
        var sprop = requireLeaf(AEMCP.getProp(slayer, args.sourceProperty || args.property));
        if (sprop === target) { AEMCP.fail("Source and target are the same property."); }
        var ref = exprRef(sprop, slayer, scomp, comp);
        var sd = valueDims(sprop), td = valueDims(target);
        if (args.sourceDimension !== undefined && args.sourceDimension !== null) {
            if (sd === 1) { AEMCP.fail("sourceDimension given but the source property is 1D."); }
            ref += "[" + Number(args.sourceDimension) + "]"; sd = 1;
        } else if (sd > 1 && td === 1) { ref += "[0]"; sd = 1; }
        var lines = ["var s = " + ref + ";"];
        if (args.multiplier !== undefined && args.multiplier !== null && Number(args.multiplier) !== 1) {
            lines.push(sd === 1 ? "s = s * " + Number(args.multiplier) + ";" : "s = mul(s, " + Number(args.multiplier) + ");");
        }
        if (args.offset !== undefined && args.offset !== null) {
            var off = args.offset;
            if (sd === 1) { lines.push("s = s + " + (AEMCP.u.isArray(off) ? Number(off[0]) : Number(off)) + ";"); }
            else {
                var arr = [];
                for (var i = 0; i < sd; i++) { arr.push(AEMCP.u.isArray(off) ? num(off[i], 0) : Number(off)); }
                // add() tolerates a longer offset vector (2D layers expose [x,y] in expressions); a manual
                // loop over another layer's s.length fails there ("undefined value"), so don't use one.
                lines.push("s = add(s, [" + arr.join(", ") + "]);");
            }
        }
        if (sd === 1 && td > 1) {
            lines.push("var o = [];");
            lines.push("for (var i = 0; i < value.length; i++) { o.push(s); }");
            lines.push("o");
        } else { lines.push("s"); }
        var o = setExpr(comp, target, lines.join("\n"), true);
        o.layer = r.layer.name;
        o.source = { comp: scomp.name, layer: slayer.name, property: AEMCP.propPath(sprop) };
        try { o.valueNow = jv(target.valueAtTime(comp.time, false)); } catch (e) {}
        return o;
    });

    AEMCP.register("convert_expression_to_keyframes", function (args) {
        var r = resolve(args), prop = r.prop, comp = r.comp, L = r.layer;
        if (!hasExpr(prop)) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' has no expression to bake."); }
        requireAnimatable(prop);
        var a = args.startTime === undefined ? Math.max(0, L.inPoint) : AEMCP.time(comp, args.startTime);
        var b = args.endTime === undefined ? Math.min(comp.duration, L.outPoint) : AEMCP.time(comp, args.endTime);
        if (!(b > a)) { AEMCP.fail("endTime must be after startTime."); }
        var step = num(args.stepFrames, 1) / comp.frameRate, fd = 1 / comp.frameRate;
        var times = [], vals = [], t, i;
        var n = Math.floor((b - a) / step + 1e-6);
        if (n + 1 > 10000) { AEMCP.fail("That would create " + (n + 1) + " keys; use a larger stepFrames or a shorter range (max 10000)."); }
        for (i = 0; i <= n; i++) { t = a + i * step; times.push(t); }
        if (Math.abs(times[times.length - 1] - b) > fd * 0.01 && b - times[times.length - 1] > fd * 0.5) { times.push(b); }
        for (i = 0; i < times.length; i++) { vals.push(prop.valueAtTime(times[i], false)); }
        var oldExpr = prop.expression;
        prop.expression = "";
        while (prop.numKeys > 0) { prop.removeKey(1); }
        if (prop.propertyValueType === PropertyValueType.TEXT_DOCUMENT) {
            for (i = 0; i < times.length; i++) { prop.setValueAtTime(times[i], vals[i]); }
        } else { prop.setValuesAtTimes(times, vals); }
        if (args.interpolation) { for (i = 1; i <= prop.numKeys; i++) { applyPreset(prop, i, args.interpolation); } }
        return keysResult(prop, { baked: times.length, from: rt(a), to: rt(b), removedExpression: oldExpr }, 20);
    });

    AEMCP.register("separate_dimensions", function (args) {
        var r = resolveLayer(args);
        var prop = requireLeaf(AEMCP.getProp(r.layer, args.property || "Position"));
        var lead = false;
        try { lead = prop.isSeparationLeader; } catch (e) {}
        if (!lead) { AEMCP.fail("'" + AEMCP.propPath(prop) + "' cannot have its dimensions separated (only Position-type properties can)."); }
        var want = args.separated === undefined ? true : !!args.separated;
        prop.dimensionsSeparated = want;
        var o = { layer: { index: r.layer.index, name: r.layer.name }, property: AEMCP.propPath(prop), dimensionsSeparated: prop.dimensionsSeparated };
        if (want) {
            o.followers = [];
            var nd = r.layer.threeDLayer ? 3 : 2;
            for (var d = 0; d < nd; d++) {
                try { var f = prop.getSeparationFollower(d); o.followers.push({ name: f.name, matchName: f.matchName, value: jv(f.value), numKeys: f.numKeys }); } catch (e2) {}
            }
        } else {
            o.value = jv(prop.value);
            o.numKeys = prop.numKeys;
        }
        return o;
    });

}());
