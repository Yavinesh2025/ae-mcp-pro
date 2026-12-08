/* effects module - effects, expression controls, presets, layer styles (ExtendScript / ES3). */
(function () {
    var u = AEMCP.u;
    var FXP = "ADBE Effect Parade";
    var PVT = PropertyValueType;

    /* ------------------------------------------------------------ effect catalogue */
    function isObsoleteCat(c) { return c === "_Obsolete" || c === "Obsolete"; }

    function allEffects() {
        var out = [], E = app.effects;
        for (var i = 0; i < E.length; i++) {
            out.push({ displayName: E[i].displayName, matchName: E[i].matchName, category: E[i].category });
        }
        return out;
    }

    /** Pick the best candidate: prefer non-obsolete, then categorized ones. */
    function best(list) {
        var i;
        for (i = 0; i < list.length; i++) { if (!isObsoleteCat(list[i].category) && list[i].category !== "") { return list[i]; } }
        for (i = 0; i < list.length; i++) { if (!isObsoleteCat(list[i].category)) { return list[i]; } }
        return list[0];
    }

    /** Resolve an installed effect by matchName or display name (case-insensitive), then by unique 'contains' match. */
    function resolveEffectDef(query) {
        if (query === undefined || query === null || u.trim(query) === "") { AEMCP.fail("'effect' is required (display name or matchName)."); }
        var q = u.trim(query), ql = q.toLowerCase(), qn = u.norm(q), all = allEffects(), i, e, hits;
        for (i = 0; i < all.length; i++) { if (all[i].matchName.toLowerCase() === ql) { return all[i]; } }
        hits = AEMCP.u.filter(all, function (x) { return x.displayName.toLowerCase() === ql; });
        if (hits.length) { return best(hits); }
        hits = AEMCP.u.filter(all, function (x) { return u.norm(x.displayName) === qn || u.norm(x.matchName) === qn; });
        if (hits.length) { return best(hits); }
        hits = AEMCP.u.filter(all, function (x) {
            return !isObsoleteCat(x.category) && (u.norm(x.displayName).indexOf(qn) >= 0 || u.norm(x.matchName).indexOf(qn) >= 0);
        });
        if (hits.length === 1) { return hits[0]; }
        if (hits.length > 1) {
            var cat = AEMCP.u.filter(hits, function (x) { return x.category !== ""; });
            if (cat.length === 1) { return cat[0]; }
            AEMCP.fail("Effect '" + q + "' is ambiguous. Matches: " + AEMCP.u.map(hits.slice(0, 20), function (x) {
                return x.displayName + " (" + x.matchName + ")";
            }).join("; ") + (hits.length > 20 ? " ..." : "") + ". Pass the exact display name or matchName.");
        }
        // close matches: any word of the query (3+ chars) found in the name
        var words = AEMCP.u.map(AEMCP.u.filter(ql.split(/[^a-z0-9]+/), function (w) { return w.length >= 3; }), function (w) { return w.substr(0, 4); }), close = [];
        for (i = 0; i < all.length && close.length < 15; i++) {
            e = all[i];
            if (isObsoleteCat(e.category)) { continue; }
            for (var w = 0; w < words.length; w++) {
                if (e.displayName.toLowerCase().indexOf(words[w]) >= 0 || e.matchName.toLowerCase().indexOf(words[w]) >= 0) {
                    close.push(e.displayName + " (" + e.matchName + ")");
                    break;
                }
            }
        }
        AEMCP.fail("No installed effect matches '" + q + "'." + (close.length ? " Close matches: " + close.join("; ") + "." : "") +
            " Use list_available_effects with 'search' to browse.");
    }

    function effectInstalled(matchName) {
        var E = app.effects;
        for (var i = 0; i < E.length; i++) { if (E[i].matchName === matchName) { return true; } }
        return false;
    }

    /* ------------------------------------------------------------ layer effects */
    function parade(L) {
        var p = null;
        try { p = L.property(FXP); } catch (e) { p = null; }
        if (!p) { AEMCP.fail("Layer '" + L.name + "' cannot hold effects (cameras and lights have no Effects group)."); }
        return p;
    }

    function effectNames(L) {
        var P = parade(L), n = [];
        for (var i = 1; i <= P.numProperties; i++) { n.push(i + ": " + P.property(i).name); }
        return n.length ? n.join(", ") : "(none)";
    }

    /** Resolve an effect on a layer: 1-based index, name, matchName, or {index}/{name}/{matchName}. */
    function getFx(L, ref) {
        var P = parade(L), i, s;
        if (ref === undefined || ref === null || ref === "") { AEMCP.fail("'effect' is required (index, name or matchName). Effects on '" + L.name + "': " + effectNames(L)); }
        if (typeof ref === "object") {
            if (ref.index !== undefined) { ref = Number(ref.index); }
            else if (ref.name !== undefined) { ref = String(ref.name); }
            else if (ref.matchName !== undefined) { ref = String(ref.matchName); }
        }
        if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
            var idx = Number(ref);
            if (idx >= 1 && idx <= P.numProperties) { return P.property(idx); }
            AEMCP.fail("Effect index " + idx + " out of range on '" + L.name + "'. Effects: " + effectNames(L));
        }
        s = String(ref);
        for (i = 1; i <= P.numProperties; i++) { if (P.property(i).name === s) { return P.property(i); } }
        for (i = 1; i <= P.numProperties; i++) { if (P.property(i).name.toLowerCase() === s.toLowerCase()) { return P.property(i); } }
        for (i = 1; i <= P.numProperties; i++) { if (P.property(i).matchName.toLowerCase() === s.toLowerCase()) { return P.property(i); } }
        for (i = 1; i <= P.numProperties; i++) { if (u.norm(P.property(i).name) === u.norm(s)) { return P.property(i); } }
        AEMCP.fail("No effect '" + s + "' on layer '" + L.name + "'. Effects: " + effectNames(L));
    }

    function layerOf(prop) { return prop.propertyGroup(prop.propertyDepth); }
    function compOfLayer(L) { return L.containingComp; }

    /* ------------------------------------------------------------ params */
    /** Flatten all leaf params of an effect (or layer-style group), recursing into sub-groups. */
    function flatParams(group, prefix, out) {
        out = out || [];
        for (var i = 1; i <= group.numProperties; i++) {
            var p = group.property(i);
            var path = prefix ? prefix + "/" + p.name : p.name;
            if (p.propertyType === PropertyType.PROPERTY) { out.push({ prop: p, path: path }); }
            else { flatParams(p, path, out); }
        }
        return out;
    }

    function isTopicMarker(p) {
        return p.propertyValueType === PVT.NO_VALUE;
    }

    function safeValue(p) {
        try { return p.value; } catch (e) { return undefined; }
    }

    /** Describe one param. full=false gives {index,name,value}. */
    function describeParam(p, path, full) {
        var o = { index: p.propertyIndex, name: p.name };
        if (path && path !== p.name) { o.path = path; }
        var t = p.propertyValueType, v = safeValue(p);
        if (t !== PVT.NO_VALUE && t !== PVT.CUSTOM_VALUE && v !== undefined) {
            if (t === PVT.COLOR) { o.value = AEMCP.hex(v); }
            else { o.value = AEMCP.toJSONValue(v); }
            if (typeof o.value === "number") { o.value = u.round(o.value, 4); }
        }
        if (t === PVT.LAYER_INDEX && v) {
            try { var c = compOfLayer(layerOf(p)); if (v >= 1 && v <= c.numLayers) { o.layerName = c.layer(v).name; } } catch (eL) {}
        }
        try { if (p.isDropdownEffect) { o.dropdownItems = p.propertyParameters; } } catch (eD) {}
        if (full) {
            o.matchName = p.matchName;
            o.valueType = AEMCP.enumName(PVT, t);
            try { if (p.hasMin) { o.min = p.minValue; } if (p.hasMax) { o.max = p.maxValue; } } catch (eM) {}
            o.numKeys = p.numKeys;
            o.canVaryOverTime = p.canVaryOverTime;
            if (t === PVT.CUSTOM_VALUE) { o.note = "custom value (curves/gradient/histogram) - not settable by script"; }
            try {
                if (p.canSetExpression && p.expression !== "") {
                    o.expression = p.expression; o.expressionEnabled = p.expressionEnabled;
                    if (p.expressionError) { o.expressionError = p.expressionError; }
                }
            } catch (eX) {}
        } else if (p.numKeys > 0) {
            o.numKeys = p.numKeys;
        }
        return o;
    }

    function blankName(p) { return u.trim(p.name) === ""; }

    function paramList(fx, full, limit) {
        var flat = flatParams(fx, "", []), out = [], skipped = 0;
        for (var i = 0; i < flat.length; i++) {
            var p = flat[i].prop;
            if (blankName(p)) { continue; }
            if (!full && (isTopicMarker(p) || p.propertyValueType === PVT.CUSTOM_VALUE)) { continue; }
            if (!full && p.parentProperty && p.parentProperty.matchName === "ADBE Effect Built In Params") { continue; }
            if (limit && out.length >= limit) { skipped++; continue; }
            out.push(describeParam(p, flat[i].path, full));
        }
        return { params: out, truncated: skipped };
    }

    function describeFx(fx, mode, limit) {
        var o = { index: fx.propertyIndex, name: fx.name, matchName: fx.matchName };
        try { o.enabled = fx.enabled; } catch (e) {}
        if (mode === "compact" || mode === "full") {
            var r = paramList(fx, mode === "full", limit);
            o.params = r.params;
            if (r.truncated) { o.paramsTruncated = r.truncated; o.note = "More params exist - use get_effect_params."; }
        }
        return o;
    }

    /** Loose key for param names: lowercase alphanumerics only (ignores spaces, punctuation, curly quotes). */
    function pn(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, ""); }

    /** Find a param in an effect by 1-based index, name, matchName, 'Group/Name' path, or 'Topic/Name' where Topic is a
        section header inside the effect (e.g. Lumetri 'Vignette/Amount', 'Creative/Saturation'). First match wins. */
    function findParam(fx, key) {
        var flat = flatParams(fx, "", []), i, s = String(key), sl = s.toLowerCase(), sn = pn(s);
        if (typeof key === "number" || /^\d+$/.test(s)) {
            var idx = Number(s);
            if (idx >= 1 && idx <= fx.numProperties) { return fx.property(idx); }
        }
        for (i = 0; i < flat.length; i++) { if (flat[i].prop.name === s || flat[i].path === s || flat[i].prop.matchName === s) { return flat[i].prop; } }
        for (i = 0; i < flat.length; i++) {
            if (flat[i].prop.name.toLowerCase() === sl || flat[i].path.toLowerCase() === sl || flat[i].prop.matchName.toLowerCase() === sl) { return flat[i].prop; }
        }
        for (i = 0; i < flat.length; i++) {
            if (!isTopicMarker(flat[i].prop) && (pn(flat[i].prop.name) === sn || pn(flat[i].path) === sn)) { return flat[i].prop; }
        }
        var slash = s.indexOf("/");
        if (slash > 0) {
            var topic = pn(s.substr(0, slash)), rest = pn(s.substr(slash + 1)), inTopic = false;
            for (i = 0; i < flat.length; i++) {
                var p = flat[i].prop;
                if (isTopicMarker(p) && !blankName(p)) { inTopic = pn(p.name) === topic; continue; }
                if (inTopic && pn(p.name) === rest) { return p; }
            }
        }
        return null;
    }

    function paramNames(fx) {
        var flat = flatParams(fx, "", []), n = [];
        for (var i = 0; i < flat.length; i++) {
            var p = flat[i].prop;
            if (isTopicMarker(p) || blankName(p) || p.propertyValueType === PVT.CUSTOM_VALUE) { continue; }
            n.push(flat[i].path);
        }
        return n.join(", ");
    }

    /** Convert a JSON value for an effect param (dropdown labels, layer refs, colors, booleans, points). */
    function convertParamValue(p, v) {
        var t = p.propertyValueType;
        var isDrop = false;
        try { isDrop = !!p.isDropdownEffect; } catch (e) {}
        if (isDrop && typeof v === "string" && !/^\d+$/.test(v)) {
            var items = p.propertyParameters, k;
            for (k = 0; k < items.length; k++) { if (String(items[k]).toLowerCase() === v.toLowerCase()) { return k + 1; } }
            for (k = 0; k < items.length; k++) { if (pn(items[k]) === pn(v)) { return k + 1; } }
            AEMCP.fail("Dropdown '" + p.name + "' has no item '" + v + "'. Items: " + items.join(", ") + " (or pass a 1-based index).");
        }
        if (t === PVT.LAYER_INDEX) {
            if (v === null || v === 0 || v === "none" || v === "") { return 0; }
            var comp = compOfLayer(layerOf(p));
            return AEMCP.getLayer(comp, v).index;
        }
        if (t === PVT.MASK_INDEX) {
            if (typeof v === "string" && !/^\d+$/.test(v)) {
                var L = layerOf(p), M = L.property("ADBE Mask Parade");
                for (var m = 1; m <= M.numProperties; m++) { if (M.property(m).name.toLowerCase() === v.toLowerCase()) { return m; } }
                AEMCP.fail("No mask named '" + v + "' on layer '" + L.name + "'.");
            }
            return Number(v);
        }
        if (t === PVT.CUSTOM_VALUE) { AEMCP.fail("Param '" + p.name + "' holds a custom value (curves/gradient/histogram) that scripts cannot set."); }
        if (t === PVT.NO_VALUE) { AEMCP.fail("'" + p.name + "' is a group/topic header, not a settable param."); }
        if (t === PVT.OneD && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) { return Number(v); }
        if (t === PVT.OneD && typeof v === "string") {
            AEMCP.fail("Param '" + p.name + "' is numeric (popup params take a 1-based item index); got '" + v + "'.");
        }
        return AEMCP.fromJSONValue(p, v);
    }

    /** Set one param. v may be a plain value, or {value?, time?, expression?, keyframes?:[{time,value}]}. */
    function setParam(p, v, comp, atTime) {
        var did = [];
        if (v !== null && typeof v === "object" && !u.isArray(v) &&
                (v.value !== undefined || v.expression !== undefined || v.keyframes !== undefined)) {
            if (v.keyframes !== undefined) {
                if (!p.canVaryOverTime) { AEMCP.fail("Param '" + p.name + "' cannot be animated."); }
                for (var k = 0; k < v.keyframes.length; k++) {
                    var kf = v.keyframes[k];
                    p.setValueAtTime(AEMCP.time(comp, kf.time), convertParamValue(p, kf.value));
                }
                did.push(v.keyframes.length + " keyframes");
            }
            if (v.value !== undefined) { did.push(setParam(p, v.value, comp, v.time !== undefined ? v.time : atTime)); }
            if (v.expression !== undefined) {
                if (!p.canSetExpression) { AEMCP.fail("Param '" + p.name + "' cannot take an expression."); }
                p.expression = String(v.expression);
                if (v.expression !== "") { p.expressionEnabled = true; }
                did.push("expression");
            }
            return did.join(", ");
        }
        var val = convertParamValue(p, v);
        if (atTime !== undefined && atTime !== null) {
            p.setValueAtTime(AEMCP.time(comp, atTime), val);
            return "keyframe";
        }
        if (p.numKeys > 0) {
            p.setValueAtTime(comp.time, val);
            return "keyframe at current time (param is animated)";
        }
        p.setValue(val);
        return "value";
    }

    /** Apply a {param: value} map to an effect, re-resolving the effect by index after each set. */
    function setParams(L, fxIndex, params, comp, atTime, strict) {
        var res = [], warnings = [], keys = u.keys(params || {});
        for (var i = 0; i < keys.length; i++) {
            var fx = parade(L).property(fxIndex);
            var p = findParam(fx, keys[i]);
            if (!p) {
                var msg = "Effect '" + fx.name + "' has no param '" + keys[i] + "'. Params: " + paramNames(fx);
                if (strict) { AEMCP.fail(msg); }
                warnings.push(msg);
                continue;
            }
            try {
                var how = setParam(p, params[keys[i]], comp, atTime);
                res.push({ param: p.name, set: how });
            } catch (e) {
                var m2 = "Could not set '" + keys[i] + "' on '" + fx.name + "': " + (e.aemcp ? e.message : e.toString());
                if (strict) { AEMCP.fail(m2); }
                warnings.push(m2);
            }
        }
        return { set: res, warnings: warnings };
    }

    function addUnique(arr, items) {
        for (var i = 0; i < items.length; i++) { if (AEMCP.u.indexOf(arr, items[i]) < 0) { arr.push(items[i]); } }
        return arr;
    }

    function layerBrief(L) { return { index: L.index, name: L.name }; }

    function addEffect(L, def, newName) {
        var P = parade(L);
        if (!P.canAddProperty(def.matchName)) {
            AEMCP.fail("Effect '" + def.displayName + "' (" + def.matchName + ") cannot be added to layer '" + L.name + "' (" + AEMCP.layerType(L) + ").");
        }
        var fx = P.addProperty(def.matchName);
        var idx = fx.propertyIndex;
        if (newName) { parade(L).property(idx).name = String(newName); }
        return idx;
    }

    /* ------------------------------------------------------------ copy helpers */
    function copyPropValue(src, dst, opts, stats) {
        var t = src.propertyValueType;
        if (t === PVT.NO_VALUE) { return; }
        try {
            if (src.numKeys > 0 && opts.keyframes) {
                while (dst.numKeys > 0) { dst.removeKey(1); }
                var k;
                for (k = 1; k <= src.numKeys; k++) { dst.setValueAtTime(src.keyTime(k), src.keyValue(k)); }
                for (k = 1; k <= src.numKeys; k++) {
                    try { dst.setInterpolationTypeAtKey(k, src.keyInInterpolationType(k), src.keyOutInterpolationType(k)); } catch (e1) {}
                    try { dst.setTemporalEaseAtKey(k, src.keyInTemporalEase(k), src.keyOutTemporalEase(k)); } catch (e2) {}
                    try { if (src.isSpatial) { dst.setSpatialTangentsAtKey(k, src.keyInSpatialTangent(k), src.keyOutSpatialTangent(k)); } } catch (e3) {}
                    try { dst.setTemporalContinuousAtKey(k, src.keyTemporalContinuous(k)); dst.setTemporalAutoBezierAtKey(k, src.keyTemporalAutoBezier(k)); } catch (e4) {}
                }
                stats.keyframes += src.numKeys;
            } else if (src.numKeys > 0) {
                dst.setValue(src.valueAtTime(src.keyTime(1), true));
            } else if (t !== PVT.CUSTOM_VALUE) {
                if (dst.numKeys > 0) { while (dst.numKeys > 0) { dst.removeKey(1); } }
                var v = src.value;
                if (!(dst.value === v)) { dst.setValue(v); }
            }
        } catch (e) {
            stats.skipped.push(src.name);
        }
        try {
            if (opts.expressions && src.canSetExpression && src.expression !== "") {
                dst.expression = src.expression;
                dst.expressionEnabled = src.expressionEnabled;
                stats.expressions++;
            }
        } catch (eX) { stats.skipped.push(src.name + " (expression)"); }
    }

    function copyGroup(src, dst, opts, stats) {
        var n = Math.min(src.numProperties, dst.numProperties);
        for (var i = 1; i <= n; i++) {
            var s = src.property(i), d = dst.property(i);
            if (s.propertyType === PropertyType.PROPERTY) { copyPropValue(s, d, opts, stats); }
            else { copyGroup(s, d, opts, stats); }
        }
    }

    /* ------------------------------------------------------------ selection helpers */
    function saveSelection(comp) {
        var s = [];
        for (var i = 0; i < comp.selectedLayers.length; i++) { s.push(comp.selectedLayers[i]); }
        return s;
    }
    function selectOnly(comp, layers) {
        var i;
        for (i = 1; i <= comp.numLayers; i++) { if (comp.layer(i).selected) { comp.layer(i).selected = false; } }
        for (i = 0; i < layers.length; i++) { layers[i].selected = true; }
    }
    function restoreSelection(comp, saved) {
        try { selectOnly(comp, saved); } catch (e) {}
    }
    function activate(comp) {
        var viewer;
        try { viewer = comp.openInViewer(); } catch (e) {}
        try {
            viewer = viewer || app.activeViewer;
            if (viewer) { viewer.setActive(); }
        } catch (e2) {}
        if (app.project.activeItem !== comp) {
            AEMCP.fail("Could not make comp '" + comp.name + "' active in the viewer (needed for menu commands/presets).");
        }
    }

    /* ------------------------------------------------------------ presets */
    function aeYear() {
        var major = parseInt(String(app.version), 10);
        return major >= 22 ? String(2000 + major) : null;
    }
    function presetRoots() {
        var roots = [];
        try {
            var b = new Folder(Folder.appPackage.fsName + "/Presets");
            if (b.exists) { roots.push({ source: "builtin", folder: b }); }
        } catch (e) {}
        try {
            var y = aeYear(), docs = Folder.myDocuments.fsName;
            var cands = [];
            if (y) { cands.push(docs + "/Adobe/After Effects " + y + "/User Presets"); }
            var adobe = new Folder(docs + "/Adobe");
            if (adobe.exists) {
                var subs = adobe.getFiles("After Effects*");
                subs.sort(function (a, b2) { return a.name < b2.name ? 1 : -1; });
                for (var i = 0; i < subs.length; i++) { cands.push(subs[i].fsName + "/User Presets"); }
            }
            for (var j = 0; j < cands.length; j++) {
                var f = new Folder(cands[j]);
                if (f.exists) { roots.push({ source: "user", folder: f }); break; }
            }
        } catch (e2) {}
        return roots;
    }
    function scanFfx(folder, rel, out, depth) {
        if (depth > 8) { return; }
        var items = folder.getFiles();
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            var nm = decodeURI(it.name);
            if (it instanceof Folder) { scanFfx(it, rel ? rel + "/" + nm : nm, out, depth + 1); }
            else if (/\.ffx$/i.test(nm)) { out.push({ category: rel, name: nm.replace(/\.ffx$/i, ""), file: it }); }
        }
    }
    function resolvePresetFile(path) {
        if (!path) { AEMCP.fail("'preset' is required: an absolute .ffx path or a 'Category/Sub/Name' path from list_presets."); }
        var s = String(path).replace(/\\/g, "/"), f = new File(s);
        if (f.exists && !(f instanceof Folder)) { return f; }
        if (!/\.ffx$/i.test(s)) { f = new File(s + ".ffx"); if (f.exists) { return f; } }
        var rel = s.replace(/^(builtin|user):/, "").replace(/^\/+/, "");
        if (!/\.ffx$/i.test(rel)) { rel += ".ffx"; }
        var roots = presetRoots(), i;
        for (i = 0; i < roots.length; i++) {
            f = new File(roots[i].folder.fsName + "/" + rel);
            if (f.exists) { return f; }
        }
        // by bare name (case-insensitive)
        var want = rel.replace(/\.ffx$/i, "").toLowerCase(), found = [];
        var leaf = want.substr(want.lastIndexOf("/") + 1);
        for (i = 0; i < roots.length; i++) {
            var list = [];
            scanFfx(roots[i].folder, "", list, 0);
            for (var j = 0; j < list.length; j++) { if (list[j].name.toLowerCase() === leaf) { found.push(list[j]); } }
        }
        if (found.length === 1) { return found[0].file; }
        if (found.length > 1) {
            AEMCP.fail("Preset name '" + leaf + "' is ambiguous: " + AEMCP.u.map(found, function (x) { return x.category + "/" + x.name; }).join("; ") + ".");
        }
        AEMCP.fail("Preset not found: '" + path + "'. Use list_presets to browse and pass '<category>/<name>'.");
    }

    /* ------------------------------------------------------------ layer styles */
    var STYLES = {
        drop_shadow: { label: "Drop Shadow", id: 9000, mn: "dropShadow/enabled" },
        inner_shadow: { label: "Inner Shadow", id: 9001, mn: "innerShadow/enabled" },
        outer_glow: { label: "Outer Glow", id: 9002, mn: "outerGlow/enabled" },
        inner_glow: { label: "Inner Glow", id: 9003, mn: "innerGlow/enabled" },
        bevel_emboss: { label: "Bevel and Emboss", id: 9004, mn: "bevelEmboss/enabled" },
        satin: { label: "Satin", id: 9005, mn: "chromeFX/enabled" },
        color_overlay: { label: "Color Overlay", id: 9006, mn: "solidFill/enabled" },
        gradient_overlay: { label: "Gradient Overlay", id: 9007, mn: "gradientFill/enabled" },
        stroke: { label: "Stroke", id: 9008, mn: "frameFX/enabled" }
    };
    function styleGroup(L, st) {
        var ls = L.property("ADBE Layer Styles");
        if (!ls) { AEMCP.fail("Layer '" + L.name + "' does not support layer styles."); }
        return ls.property(st.mn);
    }
    function styleOn(L, st) {
        try { var g = styleGroup(L, st); return !!(g && g.enabled && L.property("ADBE Layer Styles").enabled); } catch (e) { return false; }
    }
    function describeStyles(L, withParams) {
        var ls = L.property("ADBE Layer Styles"), out = [];
        if (!ls) { return out; }
        for (var i = 1; i <= ls.numProperties; i++) {
            var g = ls.property(i);
            if (!g.enabled || g.matchName === "ADBE Blend Options Group") { continue; }
            var key = null;
            for (var k in STYLES) { if (STYLES.hasOwnProperty(k) && STYLES[k].mn === g.matchName) { key = k; } }
            var o = { style: key, name: g.name, matchName: g.matchName };
            if (withParams) { o.params = paramList(g, false, 0).params; }
            out.push(o);
        }
        return out;
    }
    /** Find the menu command id for a layer style. findMenuCommandId returns effect-menu ids for 'Drop Shadow'/'Stroke', so
        accept only ids in the layer-style range and fall back to the known fixed ids (9000-9008). */
    function styleCommandId(st) {
        var id = 0;
        try { id = app.findMenuCommandId(st.label); } catch (e) { id = 0; }
        if (id >= 9000 && id <= 9020) { return id; }
        return st.id;
    }

    /* ------------------------------------------------------------ quick effect recipes */
    // Each step: { mn: matchName, alt?: [fallback matchNames], label?: effect name, params: {...} }.
    // Values are in scripting units (e.g. Drop Shadow/Glow opacity-like params are 0-255, Fill/Stroke opacity 0-1).
    var RECIPES = {
        drop_shadow: [{ mn: "ADBE Drop Shadow", params: { "Shadow Color": "#000000", "Opacity": 153, "Direction": 135, "Distance": 12, "Softness": 25 } }],
        glow: [{ mn: "ADBE Glo2", params: { "Glow Threshold": 153, "Glow Radius": 30, "Glow Intensity": 1.2 } }],
        gaussian_blur: [{ mn: "ADBE Gaussian Blur 2", params: { "Blurriness": 20, "Repeat Edge Pixels": true } }],
        directional_blur: [{ mn: "ADBE Motion Blur", params: { "Direction": 90, "Blur Length": 30 } }],
        vignette: [{ mn: "CS Vignette", params: { "Amount": 60 } }],
        color_grade: [{ mn: "ADBE Lumetri", params: { "Contrast": 15, "Saturation": 110 } }],
        black_and_white: [{ mn: "ADBE Black&White", params: {} }],
        tint: [{ mn: "ADBE Tint", params: { "Map Black To": "#000000", "Map White To": "#ffd9a0", "Amount to Tint": 100 } }],
        fill_color: [{ mn: "ADBE Fill", params: { "Color": "#ff3366" } }],
        stroke_outline: [{ mn: "ADBE Stroke", params: { "All Masks": true, "Color": "#ffffff", "Brush Size": 4, "Brush Hardness": 0.9 } }],
        noise_grain: [{ mn: "VISINF Grain Implant", alt: ["ADBE Noise2"], params: {} }],
        glitch: [
            { mn: "ADBE Wave Warp", label: "Glitch Wave", params: { "Wave Type": 2, "Wave Height": 8, "Wave Width": 60, "Direction": 0, "Wave Speed": 6, "Pinning": 1 } },
            { mn: "ADBE Displacement Map", label: "Glitch Displace", params: { "Max Horizontal Displacement": 25, "Max Vertical Displacement": 0 } }
        ],
        light_rays: [{ mn: "CC Light Rays", params: { "Intensity": 150, "Radius": 60 } }],
        radial_blur: [{ mn: "ADBE Radial Blur", params: { "Amount": 20, "Type": 2 } }],
        turbulent_displace: [{ mn: "ADBE Turbulent Displace", params: { "Amount": 40, "Size": 80 } }],
        echo: [{ mn: "ADBE Echo", params: { "Echo Time (seconds)": -0.05, "Number Of Echoes": 6, "Decay": 0.7 } }],
        motion_tile: [{ mn: "ADBE Tile", params: { "Output Width": 300, "Output Height": 300, "Mirror Edges": true } }],
        chromatic_aberration: [
            { mn: "ADBE Offset", label: "CA Offset", params: {} },
            { mn: "ADBE Set Channels", label: "CA Channels", params: {} }
        ]
    };
    // Shortcut override names per recipe -> real param names.
    var RECIPE_ALIASES = {
        color_grade: { exposure: "Exposure", contrast: "Contrast", saturation: "Saturation", temperature: "Temperature", tint: "Tint" },
        drop_shadow: { color: "Shadow Color" }, glow: { radius: "Glow Radius", intensity: "Glow Intensity", threshold: "Glow Threshold" },
        gaussian_blur: { amount: "Blurriness" }, directional_blur: { amount: "Blur Length" }, radial_blur: { center: "Center" },
        noise_grain: { amount: "Intensity" }, stroke_outline: { size: "Brush Size", width: "Brush Size" }
    };
    /** Params that depend on the layer (computed per layer). */
    function dynamicParams(key, mn, L, overrides) {
        var w = 100, h = 100;
        try { w = L.width; h = L.height; } catch (e) {}
        if (key === "glitch" && mn === "ADBE Displacement Map") { return { "Displacement Map Layer": L.index }; }
        if (key === "vignette" && mn === "ADBE Lumetri") { return { "Vignette/Amount": -2 }; }
        if (key === "noise_grain" && mn === "VISINF Grain Implant") { return { "Viewing Mode": 3, "Intensity": 0.6, "Size": 1.2 }; }
        if (key === "noise_grain" && mn === "ADBE Noise2") { return { "Amount of Noise": 15 }; }
        if (key === "chromatic_aberration") {
            var amt = overrides.amount !== undefined ? Number(overrides.amount) : 6;
            if (mn === "ADBE Offset") { return { "Shift Center To": [w / 2 + amt, h / 2] }; }
            if (mn === "ADBE Set Channels") { return { "Source Layer 1": L.index }; }
        }
        return {};
    }

    /* ================================================================== handlers */

    AEMCP.register("list_available_effects", function (args) {
        var all = allEffects(), i, out = [];
        var search = args.search ? String(args.search).toLowerCase() : null;
        var cat = args.category ? String(args.category).toLowerCase() : null;
        var incObs = !!args.includeObsolete;
        if (args.mode === "categories") {
            var counts = {}, names = [];
            for (i = 0; i < all.length; i++) {
                var c = all[i].category;
                if (!incObs && (isObsoleteCat(c) || c === "")) { continue; }
                if (counts[c] === undefined) { counts[c] = 0; names.push(c); }
                counts[c]++;
            }
            names.sort();
            return { totalEffects: all.length, categories: AEMCP.u.map(names, function (n) { return { category: n === "" ? "(uncategorized)" : n, count: counts[n] }; }) };
        }
        for (i = 0; i < all.length; i++) {
            var e = all[i];
            if (!incObs && (isObsoleteCat(e.category) || e.category === "")) { continue; }
            if (cat && e.category.toLowerCase() !== cat && u.norm(e.category) !== u.norm(cat)) { continue; }
            if (search && e.displayName.toLowerCase().indexOf(search) < 0 && e.matchName.toLowerCase().indexOf(search) < 0 &&
                    e.category.toLowerCase().indexOf(search) < 0) { continue; }
            out.push(e);
        }
        out.sort(function (a, b) {
            if (a.category !== b.category) { return a.category < b.category ? -1 : 1; }
            return a.displayName.toLowerCase() < b.displayName.toLowerCase() ? -1 : (a.displayName.toLowerCase() > b.displayName.toLowerCase() ? 1 : 0);
        });
        var offset = args.offset ? Number(args.offset) : 0, limit = args.limit ? Number(args.limit) : 200;
        var page = out.slice(offset, offset + limit);
        return { total: out.length, offset: offset, returned: page.length, effects: page,
            note: incObs ? undefined : "Obsolete and uncategorized effects hidden (includeObsolete=true to show)." };
    }, { undo: false });

    AEMCP.register("apply_effect", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        var def = resolveEffectDef(args.effect);
        var applied = [], warnings = [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            var idx = addEffect(L, def, args.name);
            if (args.params) {
                var r = setParams(L, idx, args.params, comp, undefined, false);
                addUnique(warnings, r.warnings);
            }
            var fx = parade(L).property(idx);
            if (args.enabled === false) { fx.enabled = false; }
            applied.push({ layer: layerBrief(L), effect: describeFx(fx, i === 0 ? "compact" : "none", 60) });
        }
        var res = { effect: def, applied: applied };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });

    AEMCP.register("list_layer_effects", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), P = parade(L), out = [];
        for (var i = 1; i <= P.numProperties; i++) {
            out.push(describeFx(P.property(i), args.includeParams ? (args.full ? "full" : "compact") : "none", 0));
        }
        var res = { layer: layerBrief(L), count: out.length, effects: out };
        try { var st = describeStyles(L, false); if (st.length) { res.layerStyles = st; } } catch (e) {}
        return res;
    }, { undo: false });

    AEMCP.register("get_effect_params", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), fx = getFx(L, args.effect);
        var o = describeFx(fx, "full", 0);
        o.layer = layerBrief(L);
        return o;
    }, { undo: false });

    AEMCP.register("set_effect_params", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), fx = getFx(L, args.effect);
        if (!args.params || !u.keys(args.params).length) { AEMCP.fail("'params' is required: {paramName: value}. Params: " + paramNames(fx)); }
        var idx = fx.propertyIndex;
        var r = setParams(L, idx, args.params, comp, args.time, !!args.strict);
        fx = parade(L).property(idx);
        var changed = [];
        for (var i = 0; i < r.set.length; i++) {
            var p = findParam(fx, r.set[i].param);
            var d = describeParam(p, null, false);
            d.set = r.set[i].set;
            changed.push(d);
        }
        if (!r.set.length && r.warnings.length) { AEMCP.fail(r.warnings.join(" | ")); }
        var res = { layer: layerBrief(L), effect: { index: idx, name: fx.name, matchName: fx.matchName }, changed: changed };
        if (r.warnings.length) { res.warnings = r.warnings; }
        return res;
    });

    AEMCP.register("remove_effect", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        if (!args.all && (args.effect === undefined || args.effect === null)) { AEMCP.fail("Pass 'effect' (index/name/matchName) or all=true."); }
        var removed = [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i], P = parade(L);
            if (args.all) {
                while (P.numProperties > 0) { removed.push({ layer: L.name, effect: P.property(P.numProperties).name }); P.property(P.numProperties).remove(); P = parade(L); }
            } else {
                var refs = u.isArray(args.effect) ? args.effect : [args.effect];
                var targets = [], k;
                for (k = 0; k < refs.length; k++) { targets.push(getFx(L, refs[k]).propertyIndex); }
                targets.sort(function (a, b) { return b - a; });
                for (k = 0; k < targets.length; k++) {
                    if (k > 0 && targets[k] === targets[k - 1]) { continue; }
                    var fx = parade(L).property(targets[k]);
                    removed.push({ layer: L.name, effect: fx.name });
                    fx.remove();
                }
            }
        }
        return { removed: removed, count: removed.length };
    });

    AEMCP.register("toggle_effect", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        var refs = args.effect === undefined || args.effect === null ? null : (u.isArray(args.effect) ? args.effect : [args.effect]);
        var P = parade(L), out = [], i;
        var list = [];
        if (refs === null) { for (i = 1; i <= P.numProperties; i++) { list.push(P.property(i)); } }
        else { for (i = 0; i < refs.length; i++) { list.push(getFx(L, refs[i])); } }
        for (i = 0; i < list.length; i++) {
            var fx = list[i];
            fx.enabled = args.enabled === undefined || args.enabled === null ? !fx.enabled : !!args.enabled;
            out.push({ index: fx.propertyIndex, name: fx.name, enabled: fx.enabled });
        }
        return { layer: layerBrief(L), effects: out };
    });

    AEMCP.register("rename_effect", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), fx = getFx(L, args.effect);
        if (!args.newName) { AEMCP.fail("'newName' is required."); }
        var old = fx.name;
        fx.name = String(args.newName);
        return { layer: layerBrief(L), index: fx.propertyIndex, oldName: old, name: fx.name, matchName: fx.matchName };
    });

    AEMCP.register("reorder_effect", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), fx = getFx(L, args.effect);
        var n = parade(L).numProperties, to = Number(args.moveTo);
        if (!(to >= 1 && to <= n)) { AEMCP.fail("'moveTo' must be 1.." + n + " (layer '" + L.name + "' has " + n + " effects)."); }
        var name = fx.name, from = fx.propertyIndex;
        fx.moveTo(to);
        var order = [], P = parade(L);
        for (var i = 1; i <= P.numProperties; i++) { order.push(P.property(i).name); }
        return { layer: layerBrief(L), effect: name, from: from, to: to, order: order };
    });

    AEMCP.register("duplicate_effect", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer), fx = getFx(L, args.effect);
        var count = args.count ? Math.max(1, Math.min(50, Number(args.count))) : 1, made = [];
        var srcIdx = fx.propertyIndex;
        for (var i = 0; i < count; i++) {
            var src = parade(L).property(srcIdx);
            var d = src.duplicate();
            var idx = d.propertyIndex;
            if (args.newName) { parade(L).property(idx).name = count > 1 ? String(args.newName) + " " + (i + 1) : String(args.newName); }
            made.push(describeFx(parade(L).property(idx), "none"));
        }
        return { layer: layerBrief(L), source: parade(L).property(srcIdx).name, duplicates: made };
    });

    AEMCP.register("copy_effects", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var srcComp = args.fromComp !== undefined && args.fromComp !== null ? AEMCP.getComp(args.fromComp) : comp;
        var src = AEMCP.getLayer(srcComp, args.fromLayer);
        var targets = AEMCP.getLayers(comp, args.toLayers);
        var P = parade(src), idxs = [], i, t;
        if (args.effects === undefined || args.effects === null || args.effects === "all") {
            for (i = 1; i <= P.numProperties; i++) { idxs.push(i); }
        } else {
            var refs = u.isArray(args.effects) ? args.effects : [args.effects];
            for (i = 0; i < refs.length; i++) { idxs.push(getFx(src, refs[i]).propertyIndex); }
        }
        if (!idxs.length) { AEMCP.fail("Layer '" + src.name + "' has no effects to copy."); }
        var opts = { keyframes: args.keyframes !== false, expressions: args.expressions !== false };
        var results = [];
        for (t = 0; t < targets.length; t++) {
            var T = targets[t];
            if (T === src) { continue; }
            if (args.replace) { var TP = parade(T); while (TP.numProperties > 0) { TP.property(TP.numProperties).remove(); TP = parade(T); } }
            var copied = [], stats = { keyframes: 0, expressions: 0, skipped: [] };
            for (i = 0; i < idxs.length; i++) {
                var sfx = parade(src).property(idxs[i]);
                var dropItems = null;
                try { if (sfx.numProperties >= 1 && sfx.property(1).isDropdownEffect) { dropItems = sfx.property(1).propertyParameters; } } catch (eDI) {}
                var addMn = dropItems && sfx.matchName.indexOf("Pseudo/") === 0 ? "ADBE Dropdown Control" : sfx.matchName;
                if (!parade(T).canAddProperty(addMn)) { stats.skipped.push(sfx.name + " (cannot add to this layer)"); continue; }
                var nfx = parade(T).addProperty(addMn);
                var nIdx = nfx.propertyIndex;
                if (addMn === "ADBE Dropdown Control") {
                    try { parade(T).property(nIdx).property(1).setPropertyParameters(dropItems); } catch (eSP) { stats.skipped.push(sfx.name + " (dropdown items)"); }
                }
                nfx = parade(T).property(nIdx);
                nfx.name = sfx.name;
                copyGroup(parade(src).property(idxs[i]), parade(T).property(nIdx), opts, stats);
                try { parade(T).property(nIdx).enabled = parade(src).property(idxs[i]).enabled; } catch (eE) {}
                copied.push({ index: nIdx, name: parade(T).property(nIdx).name });
            }
            var r = { layer: layerBrief(T), effects: copied, keyframes: stats.keyframes, expressions: stats.expressions };
            if (stats.skipped.length) { r.skipped = stats.skipped; }
            results.push(r);
        }
        return { from: { comp: srcComp.name, layer: src.name }, results: results };
    });

    AEMCP.register("list_presets", function (args) {
        var roots = presetRoots(), groups = {}, order = [], total = 0, i, j;
        var search = args.search ? String(args.search).toLowerCase() : null;
        var catF = args.category ? String(args.category).toLowerCase() : null;
        var src = args.source || "all", limit = args.limit ? Number(args.limit) : 400, shown = 0;
        var rootInfo = {};
        for (i = 0; i < roots.length; i++) {
            rootInfo[roots[i].source] = roots[i].folder.fsName;
            if (src !== "all" && src !== roots[i].source) { continue; }
            var list = [];
            scanFfx(roots[i].folder, "", list, 0);
            for (j = 0; j < list.length; j++) {
                var e = list[j], cat = e.category || "(root)";
                if (catF && cat.toLowerCase().indexOf(catF) !== 0) { continue; }
                if (search && (cat + "/" + e.name).toLowerCase().indexOf(search) < 0) { continue; }
                total++;
                if (shown >= limit) { continue; }
                var key = (roots[i].source === "user" ? "user:" : "") + cat;
                if (!groups[key]) { groups[key] = []; order.push(key); }
                groups[key].push(e.name);
                shown++;
            }
        }
        var out = [];
        for (i = 0; i < order.length; i++) { out.push({ category: order[i], presets: groups[order[i]] }); }
        if (!roots.length) { AEMCP.fail("No preset folders found (looked in " + Folder.appPackage.fsName + "/Presets and Documents/Adobe/After Effects <year>/User Presets)."); }
        return { roots: rootInfo, total: total, returned: shown, truncated: total > shown, groups: out,
            usage: "Pass '<category>/<name>' (e.g. 'Text/Animate In/Fade Up Characters') or an absolute .ffx path to apply_preset." };
    }, { undo: false });

    AEMCP.register("apply_preset", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        var f = resolvePresetFile(args.preset);
        var saved = saveSelection(comp), results = [];
        activate(comp);
        var before = comp.numLayers;
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            var nfx0 = 0;
            try { nfx0 = parade(L).numProperties; } catch (e0) {}
            selectOnly(comp, [L]);
            try { L.applyPreset(f); }
            catch (e) { restoreSelection(comp, saved); AEMCP.fail("applyPreset failed on '" + L.name + "': " + e.toString()); }
            var r = { layer: layerBrief(L) };
            try {
                var P = parade(L), added = [];
                for (var k = nfx0 + 1; k <= P.numProperties; k++) { added.push(P.property(k).name); }
                r.effectsAdded = added;
                r.numEffects = P.numProperties;
            } catch (e1) {}
            results.push(r);
        }
        restoreSelection(comp, saved);
        var res = { preset: f.fsName, results: results };
        if (comp.numLayers !== before) { res.note = "The preset created " + (comp.numLayers - before) + " new layer(s)."; }
        return res;
    });

    AEMCP.register("apply_quick_effect", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        var key = String(args.recipe || "").toLowerCase().replace(/[\s\-]+/g, "_");
        var recipe = RECIPES[key];
        if (!recipe) { AEMCP.fail("Unknown recipe '" + args.recipe + "'. Recipes: " + u.keys(RECIPES).join(", ")); }
        var overrides = args.params || {}, warnings = [], results = [], i, s;
        // resolve each step's matchName (with fallbacks)
        var steps = [];
        for (s = 0; s < recipe.length; s++) {
            var st = recipe[s], mn = null;
            if (effectInstalled(st.mn)) { mn = st.mn; }
            else if (st.alt) { for (var a = 0; a < st.alt.length; a++) { if (effectInstalled(st.alt[a])) { mn = st.alt[a]; break; } } }
            if (!mn && key === "vignette" && effectInstalled("ADBE Lumetri")) { mn = "ADBE Lumetri"; }
            if (!mn) { AEMCP.fail("Recipe '" + key + "' needs effect '" + st.mn + "', which is not installed."); }
            steps.push({ mn: mn, label: st.label, params: mn === st.mn ? st.params : {} });
        }
        for (i = 0; i < layers.length; i++) {
            var L = layers[i], made = [];
            var used = {};
            for (s = 0; s < steps.length; s++) {
                var step = steps[s];
                var def = { matchName: step.mn, displayName: step.mn };
                var idx = addEffect(L, def, step.label || null);
                var params = u.extend(u.extend({}, step.params), dynamicParams(key, step.mn, L, overrides));
                var r = setParams(L, idx, params, comp, undefined, false);
                addUnique(warnings, r.warnings);
                made.push(idx);
            }
            // overrides: "Effect Name/Param" targets an effect, plain names go to the first effect that has the param;
            // color_grade shortcuts (exposure/contrast/saturation/temperature) map to Lumetri params.
            var ok = u.keys(overrides);
            for (var o = 0; o < ok.length; o++) {
                var pk = ok[o], val = overrides[pk], done = false;
                if (key === "chromatic_aberration" && pk.toLowerCase() === "amount") { continue; }
                if (RECIPE_ALIASES[key] && RECIPE_ALIASES[key][pk.toLowerCase()]) { pk = RECIPE_ALIASES[key][pk.toLowerCase()]; }
                for (var m = 0; m < made.length && !done; m++) {
                    var fx = parade(L).property(made[m]);
                    var target = pk, slash = pk.indexOf("/");
                    if (slash > 0 && u.norm(pk.substr(0, slash)) === u.norm(fx.name)) { target = pk.substr(slash + 1); }
                    var p = findParam(fx, target);
                    if (p && !isTopicMarker(p)) {
                        try { setParam(p, val, comp, undefined); used[pk] = true; done = true; }
                        catch (eS) { warnings.push("Could not set '" + pk + "': " + (eS.aemcp ? eS.message : eS.toString())); done = true; }
                    }
                }
                if (!done) { warnings.push("No param '" + ok[o] + "' in recipe '" + key + "' effects."); }
            }
            if (key === "stroke_outline") {
                try { if (L.property("ADBE Mask Parade").numProperties === 0) { warnings.push("Layer '" + L.name + "' has no masks: the Stroke effect only draws along masks. Add a mask, or use add_layer_style with style 'stroke' for an outline of the layer's alpha."); } } catch (eM) {}
            }
            var desc = [];
            for (var d = 0; d < made.length; d++) { desc.push(describeFx(parade(L).property(made[d]), i === 0 && made.length <= 3 ? "compact" : "none", 30)); }
            results.push({ layer: layerBrief(L), effects: desc });
        }
        var res = { recipe: key, results: results };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });

    var CONTROL_TYPES = {
        slider: "ADBE Slider Control", angle: "ADBE Angle Control", checkbox: "ADBE Checkbox Control",
        color: "ADBE Color Control", point: "ADBE Point Control", point3d: "ADBE Point3D Control",
        layer: "ADBE Layer Control", dropdown: "ADBE Dropdown Control"
    };

    AEMCP.register("create_expression_controls", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        var controls = args.controls;
        if (!controls || !controls.length) { AEMCP.fail("'controls' is required: [{type, name, value}]. Types: " + u.keys(CONTROL_TYPES).join(", ")); }
        var out = [], warnings = [];
        for (var i = 0; i < controls.length; i++) {
            var c = controls[i], t = String(c.type || "").toLowerCase().replace(/[\s_\-]+/g, "");
            if (t === "3dpoint" || t === "point3") { t = "point3d"; }
            if (t === "menu" || t === "dropdownmenu" || t === "popup") { t = "dropdown"; }
            if (t === "bool" || t === "boolean") { t = "checkbox"; }
            var mn = CONTROL_TYPES[t];
            if (!mn) { AEMCP.fail("Unknown control type '" + c.type + "'. Types: " + u.keys(CONTROL_TYPES).join(", ")); }
            var idx = addEffect(L, { matchName: mn, displayName: mn }, null);
            if (t === "dropdown") {
                var items = c.items && c.items.length ? c.items : ["Option 1", "Option 2", "Option 3"];
                try { parade(L).property(idx).property(1).setPropertyParameters(items); }
                catch (eD) { warnings.push("Dropdown items could not be set (needs AE 17.0.1+): " + eD.toString()); }
            }
            var fx = parade(L).property(idx);
            if (c.name) { fx.name = String(c.name); }
            fx = parade(L).property(idx);
            if (c.value !== undefined && c.value !== null) {
                try { setParam(fx.property(1), c.value, comp, undefined); }
                catch (eV) { warnings.push("'" + fx.name + "': could not set value: " + (eV.aemcp ? eV.message : eV.toString())); }
            }
            fx = parade(L).property(idx);
            var d = describeFx(fx, "compact", 5);
            d.type = t;
            d.expression = "thisComp.layer(\"" + L.name.replace(/"/g, "\\\"") + "\").effect(\"" + fx.name.replace(/"/g, "\\\"") + "\")(1)";
            out.push(d);
        }
        var res = { layer: layerBrief(L), controls: out };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });

    AEMCP.register("add_layer_style", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers !== undefined ? args.layers : args.layer);
        var key = String(args.style || "").toLowerCase().replace(/[\s\-]+/g, "_").replace("and_", "");
        if (key === "bevel_and_emboss" || key === "bevel") { key = "bevel_emboss"; }
        var st = STYLES[key];
        if (!st) { AEMCP.fail("Unknown layer style '" + args.style + "'. Styles: " + u.keys(STYLES).join(", ")); }
        var i, need = [];
        for (i = 0; i < layers.length; i++) {
            if (!(layers[i] instanceof AVLayer)) { AEMCP.fail("Layer '" + layers[i].name + "' (" + AEMCP.layerType(layers[i]) + ") cannot have layer styles."); }
            styleGroup(layers[i], st);
            if (!styleOn(layers[i], st)) { need.push(layers[i]); }
        }
        var saved = saveSelection(comp);
        if (need.length) {
            var id = styleCommandId(st);
            if (!id) { AEMCP.fail("Menu command for layer style '" + st.label + "' not found in this AE version/language."); }
            try {
                for (var attempt = 0; attempt < 3 && need.length; attempt++) {
                    // AE can ignore a menu command while its window is in the background.
                    if (attempt === 1) { app.activate(); }
                    activate(comp);
                    selectOnly(comp, need);
                    app.executeCommand(id);
                    need = AEMCP.u.filter(need, function (x) { return !styleOn(x, st); });
                }
            } finally {
                restoreSelection(comp, saved);
            }
            if (need.length) {
                AEMCP.fail("Layer style '" + st.label + "' was not added to: " + AEMCP.u.map(need, function (x) { return x.name; }).join(", ") +
                    ". The comp must be open in the viewer with the layer selected; retry, or check that the menu command exists (id " + id + ").");
            }
        }
        var results = [], warnings = [];
        for (i = 0; i < layers.length; i++) {
            var L = layers[i];
            if (args.params) {
                var keys = u.keys(args.params);
                for (var k = 0; k < keys.length; k++) {
                    var g = styleGroup(L, st), p = findParam(g, keys[k]);
                    if (!p) { warnings.push("Style '" + st.label + "' has no param '" + keys[k] + "'. Params: " + paramNames(g)); continue; }
                    try { setParam(p, args.params[keys[k]], comp, undefined); }
                    catch (e) { warnings.push("Could not set '" + keys[k] + "': " + (e.aemcp ? e.message : e.toString())); }
                }
            }
            results.push({ layer: layerBrief(L), style: st.label, params: paramList(styleGroup(L, st), false, 0).params });
        }
        var res = { style: key, results: results };
        if (warnings.length) { res.warnings = warnings; }
        return res;
    });

    AEMCP.register("get_layer_styles", function (args) {
        var comp = AEMCP.getComp(args.comp), L = AEMCP.getLayer(comp, args.layer);
        if (!(L instanceof AVLayer)) { AEMCP.fail("Layer '" + L.name + "' cannot have layer styles."); }
        return { layer: layerBrief(L), styles: describeStyles(L, args.includeParams !== false), available: u.keys(STYLES) };
    }, { undo: false });
}());
