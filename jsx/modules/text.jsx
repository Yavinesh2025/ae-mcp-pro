/* text module: text layers, styles, fonts, animators, presets, path text, box text, text -> shapes.
   Uses AEMCP core helpers. Everything is wrapped so local helpers do not leak into AE's global scope. */
(function () {
    var u = AEMCP.u;

    /* ------------------------------------------------------------ basics */
    function getTextLayer(comp, ref) {
        var L = AEMCP.getLayer(comp, ref);
        if (!(L instanceof TextLayer)) { AEMCP.fail("Layer '" + L.name + "' is not a text layer (it is " + AEMCP.layerType(L) + ")."); }
        return L;
    }
    function textProps(L) { return L.property("ADBE Text Properties"); }
    function srcText(L) { return textProps(L).property("ADBE Text Document"); }
    function animGroup(L) { return textProps(L).property("ADBE Text Animators"); }
    function normText(s) { return String(s).replace(/\r\n|\n/g, "\r"); }
    function r2(n) { return u.round(n, 3); }
    function has(o, k) { return u.has(o, k); }
    function num(v, label) {
        var n = Number(v);
        if (isNaN(n)) { AEMCP.fail("'" + label + "' must be a number (got '" + v + "')."); }
        return n;
    }

    /* ------------------------------------------------------------ fonts */
    function flatFonts() {
        var all, out = [], i, j, g;
        try { all = app.fonts.allFonts; } catch (e) { AEMCP.fail("Font listing needs After Effects 24.0 or newer (app.fonts is unavailable)."); }
        for (i = 0; i < all.length; i++) {
            g = all[i];
            if (g && g.length !== undefined && typeof g !== "string") {
                for (j = 0; j < g.length; j++) { out.push(g[j]); }
            } else if (g) { out.push(g); }
        }
        return out;
    }
    function fontJSON(f) {
        return { family: f.familyName, style: f.styleName, postScriptName: f.postScriptName };
    }
    var STYLE_PREF = { regular: 100, book: 90, roman: 90, normal: 90, medium: 60, text: 50 };
    function fontScore(q, f) {
        var n = u.norm;
        var ps = n(f.postScriptName), full = n(f.fullName), fam = n(f.familyName), sty = n(f.styleName);
        if (!q) { return 0; }
        if (q === ps) { return 1000; }
        if (q === full) { return 990; }
        if (q === fam + sty) { return 980; }
        if (fam && q.indexOf(fam) === 0) {
            var rest = q.substr(fam.length), base = 500 + fam.length;
            if (rest === "") { return base + (STYLE_PREF[sty] || 0) - sty.length / 10; }
            if (rest === sty) { return base + 300; }
            if (sty.indexOf(rest) >= 0 || rest.indexOf(sty) >= 0) { return base + 150 - Math.abs(sty.length - rest.length); }
            return base - 200;
        }
        if (fam && fam.indexOf(q) === 0) { return 300 + (STYLE_PREF[sty] || 0) / 10 - (fam.length - q.length) / 10; }
        // token overlap fallback
        var toks = String(q).split(/\s+/), hit = 0;
        for (var i = 0; i < toks.length; i++) { if (toks[i] && full.indexOf(toks[i]) >= 0) { hit++; } }
        if (!hit && full.indexOf(q) >= 0) { return 200; }
        return toks.length ? Math.round(150 * hit / toks.length) : 0;
    }
    function rankFonts(query, max) {
        var q = u.norm(query), fonts = flatFonts(), scored = [], i, seen = {};
        // token fallback needs spaces kept
        var qTok = String(query).toLowerCase();
        for (i = 0; i < fonts.length; i++) {
            if (seen[fonts[i].postScriptName]) { continue; }
            seen[fonts[i].postScriptName] = true;
            var s = fontScore(q, fonts[i]);
            if (s < 150) {
                var toks = qTok.split(/[\s\-_]+/), hit = 0, full = String(fonts[i].fullName).toLowerCase() + " " + String(fonts[i].postScriptName).toLowerCase();
                for (var t = 0; t < toks.length; t++) { if (toks[t] && full.indexOf(toks[t]) >= 0) { hit++; } }
                s = Math.max(s, toks.length ? Math.round(150 * hit / toks.length) : 0);
            }
            if (s > 0) { scored.push({ f: fonts[i], score: s }); }
        }
        scored.sort(function (a, b) { return b.score - a.score; });
        return { total: fonts.length, list: scored.slice(0, max || 6) };
    }
    /** Font arg -> PostScript name that exists. Fails with suggestions when nothing close is installed. */
    function resolveFont(name, notes) {
        if (name === undefined || name === null || name === "") { return null; }
        name = String(name);
        var exists = false;
        try { var r = app.fonts.getFontsByPostScriptName(name); exists = r && r.length > 0; } catch (e) { return name; }
        if (exists) { return name; }
        var ranked = rankFonts(name, 5);
        if (ranked.list.length && ranked.list[0].score >= 300) {
            var ps = ranked.list[0].f.postScriptName;
            if (notes) { notes.push("Font '" + name + "' resolved to '" + ps + "'."); }
            return ps;
        }
        AEMCP.fail("Font '" + name + "' is not installed. Closest: " +
            (ranked.list.length ? AEMCP.u.map(ranked.list, function (x) { return x.f.postScriptName; }).join(", ") : "none") +
            ". Use list_fonts / find_font to get a PostScript name.");
    }

    /* ------------------------------------------------------------ styles */
    var JUST = { left: "LEFT_JUSTIFY", center: "CENTER_JUSTIFY", centre: "CENTER_JUSTIFY", right: "RIGHT_JUSTIFY",
        justify: "FULL_JUSTIFY_LASTLINE_LEFT", justify_left: "FULL_JUSTIFY_LASTLINE_LEFT", justify_center: "FULL_JUSTIFY_LASTLINE_CENTER",
        justify_right: "FULL_JUSTIFY_LASTLINE_RIGHT", justify_all: "FULL_JUSTIFY_LASTLINE_FULL", justify_full: "FULL_JUSTIFY_LASTLINE_FULL" };
    var STYLE_KEYS = ["font", "fontSize", "fillColor", "strokeColor", "strokeWidth", "applyFill", "applyStroke", "strokeOverFill",
        "tracking", "leading", "autoLeading", "justification", "allCaps", "smallCaps", "fauxBold", "fauxItalic", "baselineShift",
        "horizontalScale", "verticalScale", "superscript", "subscript", "firstLineIndent", "startIndent", "endIndent",
        "spaceBefore", "spaceAfter"];

    /** Validate & normalize a style object once (font resolved), so it can be applied to many docs/ranges. */
    function prepStyle(style, notes) {
        var s = {}, k;
        if (!style) { return s; }
        for (k in style) {
            if (!style.hasOwnProperty(k)) { continue; }
            if (AEMCP.u.indexOf(STYLE_KEYS, k) < 0) { AEMCP.fail("Unknown style field '" + k + "'. Valid: " + STYLE_KEYS.join(", ")); }
            if (style[k] === undefined || style[k] === null) { continue; }
            s[k] = style[k];
        }
        if (s.font !== undefined) { s.font = resolveFont(s.font, notes); }
        if (s.fillColor !== undefined) { s.fillColor = AEMCP.color(s.fillColor); }
        if (s.strokeColor !== undefined) { s.strokeColor = AEMCP.color(s.strokeColor); }
        if (s.justification !== undefined) {
            var j = String(s.justification).toLowerCase().replace(/[\s\-]+/g, "_");
            s.justification = AEMCP.enumValue(ParagraphJustification, JUST[j] || String(s.justification), "justification (use left, center, right, justify, justify_center, justify_right, justify_all)");
        }
        return s;
    }
    /** Apply a prepared style to a TextDocument or a CharacterRange. */
    function applyStyle(t, s) {
        var simple = ["fontSize", "strokeWidth", "tracking", "baselineShift", "horizontalScale", "verticalScale",
            "firstLineIndent", "startIndent", "endIndent", "spaceBefore", "spaceAfter"];
        var bools = ["applyFill", "applyStroke", "strokeOverFill", "autoLeading", "fauxBold", "fauxItalic",
            "superscript", "subscript"];
        if (s.allCaps !== undefined || s.smallCaps !== undefined) {
            // AE 24.x+: allCaps/smallCaps are read-only, caps go through fontCapsOption
            var capsOk = false;
            try {
                t.fontCapsOption = s.allCaps ? FontCapsOption.FONT_ALL_CAPS : (s.smallCaps ? FontCapsOption.FONT_SMALL_CAPS : FontCapsOption.FONT_NORMAL_CAPS);
                capsOk = true;
            } catch (eC) {}
            if (!capsOk) {
                if (s.allCaps !== undefined) { t.allCaps = !!s.allCaps; }
                if (s.smallCaps !== undefined) { t.smallCaps = !!s.smallCaps; }
            }
        }
        var i, k;
        if (s.font !== undefined) { t.font = s.font; }
        if (s.fillColor !== undefined) { t.applyFill = true; t.fillColor = s.fillColor; }
        if (s.strokeColor !== undefined) { t.applyStroke = true; t.strokeColor = s.strokeColor; }
        for (i = 0; i < simple.length; i++) {
            k = simple[i];
            if (s[k] !== undefined) { t[k] = num(s[k], k); }
        }
        if (s.strokeWidth !== undefined && Number(s.strokeWidth) > 0 && s.applyStroke === undefined) { t.applyStroke = true; }
        if (s.leading !== undefined) { t.autoLeading = false; t.leading = num(s.leading, "leading"); }
        for (i = 0; i < bools.length; i++) {
            k = bools[i];
            if (s[k] !== undefined) { t[k] = !!s[k]; }
        }
        if (s.justification !== undefined) { t.justification = s.justification; }
        return t;
    }
    function styleKeys(s) { return AEMCP.u.keys(s); }

    /* ------------------------------------------------------------ describers */
    function enumNameOr(enumObjName, v) {
        try { return AEMCP.enumName($.global[enumObjName], v); } catch (e) { return v; }
    }
    function docInfo(td) {
        var o = AEMCP.textDocToJSON(td);
        var extra = ["fontFamily", "fontStyle", "paragraphCount", "composedLineCount", "superscript", "subscript",
            "firstLineIndent", "startIndent", "endIndent", "spaceBefore", "spaceAfter"];
        for (var i = 0; i < extra.length; i++) {
            try { var v = td[extra[i]]; if (v !== undefined) { o[extra[i]] = AEMCP.toJSONValue(v); } } catch (e) {}
        }
        if (o.fillColor) { o.fillHex = AEMCP.hex(o.fillColor); }
        if (o.strokeColor) { o.strokeHex = AEMCP.hex(o.strokeColor); }
        if (o.boxText) {
            try { o.boxVerticalAlignment = enumNameOr("BoxVerticalAlignment", td.boxVerticalAlignment); } catch (e1) {}
            try { o.boxAutoFitPolicy = enumNameOr("BoxAutoFitPolicy", td.boxAutoFitPolicy); } catch (e2) {}
        }
        return o;
    }
    function bounds(L, t) {
        try {
            var r = L.sourceRectAtTime(t, false);
            return { left: r2(r.left), top: r2(r.top), width: r2(r.width), height: r2(r.height) };
        } catch (e) { return null; }
    }
    /** Compact text document summary for mutation results (get_text_info returns the full document). */
    function docSummary(td) {
        var o = { text: td.text, font: td.font, fontSize: r2(td.fontSize) };
        try { if (td.applyFill) { o.fill = AEMCP.hex(td.fillColor); } } catch (e1) {}
        try { if (td.applyStroke) { o.stroke = AEMCP.hex(td.strokeColor); o.strokeWidth = r2(td.strokeWidth); } } catch (e2) {}
        try { o.tracking = td.tracking; } catch (e3) {}
        try { o.justification = AEMCP.enumName(ParagraphJustification, td.justification); } catch (e4) {}
        try { if (td.boxText) { o.boxTextSize = AEMCP.toJSONValue(td.boxTextSize); o.boxTextPos = AEMCP.toJSONValue(td.boxTextPos); } } catch (e5) {}
        return o;
    }
    function describeText(L, t, extra) {
        var o = AEMCP.describeLayer(L);
        o.textDocument = docSummary(srcText(L).valueAtTime(t, false));
        o.bounds = bounds(L, t);
        if (extra) { u.extend(o, extra); }
        return o;
    }
    /** Runs of identical character style (font/size/fill/stroke...). Capped for long texts. */
    function styleRuns(td, maxChars) {
        var runs = [], n = String(td.text).length, last = null, i, cr, key, cur;
        if (typeof td.characterRange !== "function") { return { error: "characterRange needs AE 24.3+" }; }
        n = Math.min(n, maxChars || 1000);
        for (i = 0; i < n; i++) {
            try { cr = td.characterRange(i, i + 1); } catch (e) { break; }
            cur = { font: cr.font, fontSize: r2(cr.fontSize), fauxBold: cr.fauxBold, fauxItalic: cr.fauxItalic, tracking: cr.tracking };
            try { cur.fillColor = cr.applyFill ? AEMCP.hex(cr.fillColor) : null; } catch (e1) {}
            try { cur.strokeColor = cr.applyStroke ? AEMCP.hex(cr.strokeColor) : null; cur.strokeWidth = r2(cr.strokeWidth); } catch (e2) {}
            key = AEMCP.json.stringify(cur);
            if (last && last.key === key) { last.run.end = i + 1; }
            else { last = { key: key, run: u.extend({ start: i, end: i + 1 }, cur) }; runs.push(last); }
        }
        return AEMCP.u.map(runs, function (r) { r.run.text = String(td.text).substring(r.run.start, r.run.end); return r.run; });
    }

    /* ------------------------------------------------------------ animator tables */
    var ANIM_PROPS = {
        anchorPoint: "ADBE Text Anchor Point 3D", position: "ADBE Text Position 3D", scale: "ADBE Text Scale 3D",
        skew: "ADBE Text Skew", skewAxis: "ADBE Text Skew Axis", rotation: "ADBE Text Rotation",
        rotationX: "ADBE Text Rotation X", rotationY: "ADBE Text Rotation Y", opacity: "ADBE Text Opacity",
        fillOpacity: "ADBE Text Fill Opacity", strokeOpacity: "ADBE Text Stroke Opacity",
        fillColor: "ADBE Text Fill Color", strokeColor: "ADBE Text Stroke Color", fillHue: "ADBE Text Fill Hue",
        fillSaturation: "ADBE Text Fill Saturation", fillBrightness: "ADBE Text Fill Brightness",
        strokeWidth: "ADBE Text Stroke Width", tracking: "ADBE Text Tracking Amount", lineSpacing: "ADBE Text Line Spacing",
        lineAnchor: "ADBE Text Line Anchor", characterOffset: "ADBE Text Character Offset", blur: "ADBE Text Blur"
    };
    var ANIM_PROPS_REV = {};
    (function () { for (var k in ANIM_PROPS) { if (ANIM_PROPS.hasOwnProperty(k)) { ANIM_PROPS_REV[ANIM_PROPS[k]] = k; } } }());
    var SEL_KEYS = {
        "ADBE Text Percent Start": "start", "ADBE Text Percent End": "end", "ADBE Text Percent Offset": "offset",
        "ADBE Text Index Start": "indexStart", "ADBE Text Index End": "indexEnd", "ADBE Text Index Offset": "indexOffset",
        "ADBE Text Range Units": "units", "ADBE Text Range Type2": "basedOn", "ADBE Text Selector Mode": "mode",
        "ADBE Text Selector Max Amount": "amount", "ADBE Text Range Shape": "shape", "ADBE Text Selector Smoothness": "smoothness",
        "ADBE Text Levels Max Ease": "easeHigh", "ADBE Text Levels Min Ease": "easeLow", "ADBE Text Randomize Order": "randomize",
        "ADBE Text Random Seed": "seed", "ADBE Text Wiggly Max Amount": "maxAmount", "ADBE Text Wiggly Min Amount": "minAmount",
        "ADBE Text Temporal Freq": "wigglesPerSecond", "ADBE Text Character Correlation": "correlation",
        "ADBE Text Temporal Phase": "temporalPhase", "ADBE Text Spatial Phase": "spatialPhase",
        "ADBE Text Wiggly Lock Dim": "lockDimensions", "ADBE Text Wiggly Random Seed": "seed",
        "ADBE Text Expressible Amount": "amount"
    };
    var SEL_ENUMS = {
        units: ["percentage", "index"],
        basedOn: ["characters", "characters_excluding_spaces", "words", "lines"],
        mode: ["add", "subtract", "intersect", "min", "max", "difference"],
        shape: ["square", "ramp_up", "ramp_down", "triangle", "round", "smooth"]
    };
    var SEL_TYPES = { range: "ADBE Text Selector", wiggly: "ADBE Text Wiggly Selector", expression: "ADBE Text Expressible Selector" };
    function enumIdx(list, v, label) {
        if (typeof v === "number") {
            if (v >= 1 && v <= list.length) { return v; }
            AEMCP.fail("'" + label + "' index " + v + " out of range 1.." + list.length + " (" + list.join(", ") + ").");
        }
        var n = u.norm(v);
        for (var i = 0; i < list.length; i++) { if (u.norm(list[i]) === n) { return i + 1; } }
        AEMCP.fail("Unknown " + label + " '" + v + "'. Valid: " + list.join(", "));
    }
    function findLeaf(group, mn) {
        for (var i = 1; i <= group.numProperties; i++) {
            var p = group.property(i);
            if (p.matchName === mn) { return p; }
            if (p.propertyType !== PropertyType.PROPERTY) { var r = findLeaf(p, mn); if (r) { return r; } }
        }
        return null;
    }
    function selectorType(sel) {
        if (sel.matchName === SEL_TYPES.wiggly) { return "wiggly"; }
        if (sel.matchName === SEL_TYPES.expression) { return "expression"; }
        return "range";
    }
    function describeSelector(sel) {
        var o = { index: sel.propertyIndex, name: sel.name, type: selectorType(sel), enabled: sel.enabled, settings: {}, keyframed: [] };
        function walk(g) {
            for (var i = 1; i <= g.numProperties; i++) {
                var p = g.property(i);
                if (p.propertyType !== PropertyType.PROPERTY) { walk(p); continue; }
                var key = SEL_KEYS[p.matchName] || p.name;
                var v = null;
                try { v = AEMCP.toJSONValue(p.value); } catch (e) {}
                if (SEL_ENUMS[key] && typeof v === "number") { v = SEL_ENUMS[key][v - 1] || v; }
                if (key === "randomize" || key === "lockDimensions") { v = !!v; }
                o.settings[key] = v;
                if (p.numKeys > 0) { o.keyframed.push(key + " (" + p.numKeys + " keys)"); }
                if (p.canSetExpression && p.expression) { o.settings[key + "Expression"] = p.expression; }
            }
        }
        walk(sel);
        if (o.type === "range") {
            var units = o.settings.units;
            if (units === "index") { delete o.settings.start; delete o.settings.end; delete o.settings.offset; }
            else { delete o.settings.indexStart; delete o.settings.indexEnd; delete o.settings.indexOffset; }
        }
        return o;
    }
    function describeAnimator(anim) {
        var o = { index: anim.propertyIndex, name: anim.name, enabled: anim.enabled, path: AEMCP.propPath(anim), properties: [], selectors: [] };
        var props = anim.property("ADBE Text Animator Properties"), sels = anim.property("ADBE Text Selectors"), i;
        for (i = 1; i <= props.numProperties; i++) {
            var p = props.property(i);
            if (!p.canSetExpression) { continue; }
            var d = { key: ANIM_PROPS_REV[p.matchName] || p.matchName, name: p.name, path: AEMCP.propPath(p), numKeys: p.numKeys };
            try { d.value = AEMCP.toJSONValue(p.value); } catch (e) {}
            if (p.expression) { d.expression = p.expression; }
            o.properties.push(d);
        }
        for (i = 1; i <= sels.numProperties; i++) { o.selectors.push(describeSelector(sels.property(i))); }
        return o;
    }
    function getAnimator(L, ref, allowLast) {
        var g = animGroup(L), i;
        if (!g.numProperties) { AEMCP.fail("Text layer '" + L.name + "' has no animators."); }
        if ((ref === undefined || ref === null || ref === "") && allowLast) { return g.property(g.numProperties); }
        if (typeof ref === "number" || /^\d+$/.test(String(ref))) {
            var n = Number(ref);
            if (n < 1 || n > g.numProperties) { AEMCP.fail("Animator index " + n + " out of range (layer has " + g.numProperties + ")."); }
            return g.property(n);
        }
        var names = [];
        for (i = 1; i <= g.numProperties; i++) {
            names.push(g.property(i).name);
            if (g.property(i).name.toLowerCase() === String(ref).toLowerCase()) { return g.property(i); }
        }
        AEMCP.fail("No animator '" + ref + "'. Animators: " + names.join(", "));
    }
    function animByIndex(L, idx) { return animGroup(L).property(idx); }

    /* ------------------------------------------------------------ keyframe helpers */
    function easeArr(prop, speed, infl) {
        var t = prop.propertyValueType, n = 1;
        if (t !== PropertyValueType.TwoD_SPATIAL && t !== PropertyValueType.ThreeD_SPATIAL) {
            try { var v = prop.value; if (AEMCP.u.isArray(v)) { n = v.length; } } catch (e) {}
            if (t === PropertyValueType.COLOR) { n = 1; }
        }
        var out = [];
        for (var i = 0; i < n; i++) { out.push(new KeyframeEase(speed, infl)); }
        return out;
    }
    var EASES = ["linear", "easy_ease", "easy_ease_in", "easy_ease_out", "hold"];
    /** Set two keyframes and an ease. easy_ease_out = slow departure, easy_ease_in = slow arrival (AE naming). */
    function twoKeys(prop, t0, v0, t1, v1, ease) {
        ease = ease || "easy_ease";
        if (AEMCP.u.indexOf(EASES, ease) < 0) { AEMCP.fail("Unknown ease '" + ease + "'. Valid: " + EASES.join(", ")); }
        prop.setValueAtTime(t0, AEMCP.fromJSONValue(prop, v0));
        prop.setValueAtTime(t1, AEMCP.fromJSONValue(prop, v1));
        var k0 = prop.nearestKeyIndex(t0), k1 = prop.nearestKeyIndex(t1);
        if (ease === "hold") {
            prop.setInterpolationTypeAtKey(k0, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
            return;
        }
        if (ease === "linear") {
            prop.setInterpolationTypeAtKey(k0, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            prop.setInterpolationTypeAtKey(k1, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            return;
        }
        try {
            var outE = (ease === "easy_ease" || ease === "easy_ease_out") ? easeArr(prop, 0, 33.33) : easeArr(prop, 0, 0.1);
            var inE = (ease === "easy_ease" || ease === "easy_ease_in") ? easeArr(prop, 0, 33.33) : easeArr(prop, 0, 0.1);
            prop.setInterpolationTypeAtKey(k0, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
            prop.setInterpolationTypeAtKey(k1, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
            prop.setTemporalEaseAtKey(k0, prop.keyInTemporalEase(k0), outE);
            prop.setTemporalEaseAtKey(k1, inE, prop.keyOutTemporalEase(k1));
            if (ease === "easy_ease_in") {
                prop.setInterpolationTypeAtKey(k0, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            } else if (ease === "easy_ease_out") {
                prop.setInterpolationTypeAtKey(k1, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            }
        } catch (e) {}
    }
    /** value: static value, or { keys: [{time, value}] } */
    function setPropValue(comp, prop, v) {
        if (v && typeof v === "object" && !AEMCP.u.isArray(v) && AEMCP.u.isArray(v.keys)) {
            for (var i = 0; i < v.keys.length; i++) {
                prop.setValueAtTime(AEMCP.time(comp, v.keys[i].time), AEMCP.fromJSONValue(prop, v.keys[i].value));
            }
            return;
        }
        if (prop.numKeys > 0) { prop.setValueAtTime(comp.time, AEMCP.fromJSONValue(prop, v)); return; }
        prop.setValue(AEMCP.fromJSONValue(prop, v));
    }

    /* ------------------------------------------------------------ animator building */
    function animPropMN(key) {
        if (ANIM_PROPS[key]) { return ANIM_PROPS[key]; }
        for (var k in ANIM_PROPS) { if (ANIM_PROPS.hasOwnProperty(k) && u.norm(k) === u.norm(key)) { return ANIM_PROPS[k]; } }
        if (/^ADBE /.test(String(key))) { return key; }
        AEMCP.fail("Unknown animator property '" + key + "'. Valid: " + AEMCP.u.keys(ANIM_PROPS).join(", "));
    }
    /** Apply settings to a selector (range / wiggly / expression). */
    function applySelector(comp, sel, cfg) {
        if (!cfg) { return; }
        var type = selectorType(sel), k, mn, p, v;
        var units = 1;
        if (type === "range" && has(cfg, "units")) {
            units = enumIdx(SEL_ENUMS.units, cfg.units, "units");
            findLeaf(sel, "ADBE Text Range Units").setValue(units);
        } else if (type === "range") {
            try { units = findLeaf(sel, "ADBE Text Range Units").value; } catch (e0) {}
        }
        var map = {
            start: units === 2 ? "ADBE Text Index Start" : "ADBE Text Percent Start",
            end: units === 2 ? "ADBE Text Index End" : "ADBE Text Percent End",
            offset: units === 2 ? "ADBE Text Index Offset" : "ADBE Text Percent Offset",
            basedOn: "ADBE Text Range Type2", mode: "ADBE Text Selector Mode",
            amount: type === "expression" ? "ADBE Text Expressible Amount" : "ADBE Text Selector Max Amount",
            shape: "ADBE Text Range Shape", smoothness: "ADBE Text Selector Smoothness", easeHigh: "ADBE Text Levels Max Ease",
            easeLow: "ADBE Text Levels Min Ease", randomize: "ADBE Text Randomize Order",
            seed: type === "wiggly" ? "ADBE Text Wiggly Random Seed" : "ADBE Text Random Seed",
            maxAmount: "ADBE Text Wiggly Max Amount", minAmount: "ADBE Text Wiggly Min Amount",
            wigglesPerSecond: "ADBE Text Temporal Freq", correlation: "ADBE Text Character Correlation",
            temporalPhase: "ADBE Text Temporal Phase", spatialPhase: "ADBE Text Spatial Phase", lockDimensions: "ADBE Text Wiggly Lock Dim"
        };
        for (k in cfg) {
            if (!cfg.hasOwnProperty(k) || k === "units" || k === "type" || k === "amountExpression" || cfg[k] === undefined || cfg[k] === null) { continue; }
            mn = map[k];
            if (!mn) { AEMCP.fail("Unknown selector setting '" + k + "'. Valid: " + AEMCP.u.keys(map).join(", ") + ", units, amountExpression"); }
            p = findLeaf(sel, mn);
            if (!p) { AEMCP.fail("Setting '" + k + "' does not exist on a " + type + " selector."); }
            v = cfg[k];
            if (SEL_ENUMS[k]) { v = enumIdx(SEL_ENUMS[k], v, k); }
            if (typeof v === "boolean") { v = v ? 1 : 0; }
            setPropValue(comp, p, v);
        }
        if (cfg.amountExpression) {
            p = findLeaf(sel, map.amount);
            p.expression = String(cfg.amountExpression);
        }
    }
    /** Animate a selector setting from -> to. spec: {property, from, to, startTime, duration, ease} */
    function animateSelector(comp, L, sel, spec, defStart) {
        var type = selectorType(sel), units = 1;
        try { units = findLeaf(sel, "ADBE Text Range Units").value; } catch (e) {}
        var key = spec.property || "offset";
        var mnMap = { start: units === 2 ? "ADBE Text Index Start" : "ADBE Text Percent Start",
            end: units === 2 ? "ADBE Text Index End" : "ADBE Text Percent End",
            offset: units === 2 ? "ADBE Text Index Offset" : "ADBE Text Percent Offset",
            amount: type === "wiggly" ? "ADBE Text Wiggly Max Amount" : "ADBE Text Selector Max Amount",
            maxAmount: "ADBE Text Wiggly Max Amount", minAmount: "ADBE Text Wiggly Min Amount",
            wigglesPerSecond: "ADBE Text Temporal Freq", correlation: "ADBE Text Character Correlation",
            temporalPhase: "ADBE Text Temporal Phase", spatialPhase: "ADBE Text Spatial Phase",
            smoothness: "ADBE Text Selector Smoothness", easeHigh: "ADBE Text Levels Max Ease", easeLow: "ADBE Text Levels Min Ease" };
        var mn = mnMap[key];
        if (!mn) { AEMCP.fail("Cannot animate selector setting '" + key + "'. Valid: " + AEMCP.u.keys(mnMap).join(", ")); }
        var p = findLeaf(sel, mn);
        if (!p) { AEMCP.fail("Setting '" + key + "' does not exist on a " + type + " selector."); }
        var t0 = has(spec, "startTime") ? AEMCP.time(comp, spec.startTime) : defStart;
        var dur = has(spec, "duration") ? AEMCP.time(comp, spec.duration) : 1;
        if (!has(spec, "from") || !has(spec, "to")) { AEMCP.fail("animate needs 'from' and 'to'."); }
        twoKeys(p, t0, spec.from, t0 + dur, spec.to, spec.ease);
        return { property: key, from: spec.from, to: spec.to, startTime: r2(t0), endTime: r2(t0 + dur), ease: spec.ease || "easy_ease" };
    }
    /** Build one animator. cfg: {name, properties:{key: value|{keys}}, selector:{...}|false, animate: spec|[spec]}.
        Returns the animator index (references are re-resolved after every addProperty). */
    function buildAnimator(comp, L, cfg) {
        var anim = animGroup(L).addProperty("ADBE Text Animator");
        var idx = anim.propertyIndex, k, p;
        if (cfg.name) { anim.name = String(cfg.name); }
        var props = cfg.properties || {};
        var pk = AEMCP.u.keys(props);
        if (!pk.length) { AEMCP.fail("'properties' needs at least one animator property, e.g. {opacity: 0}. Valid: " + AEMCP.u.keys(ANIM_PROPS).join(", ")); }
        for (k = 0; k < pk.length; k++) {
            var mn = animPropMN(pk[k]);
            animByIndex(L, idx).property("ADBE Text Animator Properties").addProperty(mn);
        }
        for (k = 0; k < pk.length; k++) {
            p = animByIndex(L, idx).property("ADBE Text Animator Properties").property(animPropMN(pk[k]));
            setPropValue(comp, p, props[pk[k]]);
        }
        var animated = [];
        if (cfg.selector !== false) {
            var sc = cfg.selector || {};
            var stype = sc.type || "range";
            if (!SEL_TYPES[stype]) { AEMCP.fail("Unknown selector type '" + stype + "'. Valid: range, wiggly, expression"); }
            var sel = animByIndex(L, idx).property("ADBE Text Selectors").addProperty(SEL_TYPES[stype]);
            var sIdx = sel.propertyIndex;
            sel = animByIndex(L, idx).property("ADBE Text Selectors").property(sIdx);
            applySelector(comp, sel, sc);
            var specs = cfg.animate ? (AEMCP.u.isArray(cfg.animate) ? cfg.animate : [cfg.animate]) : [];
            for (k = 0; k < specs.length; k++) {
                sel = animByIndex(L, idx).property("ADBE Text Selectors").property(sIdx);
                animated.push(animateSelector(comp, L, sel, specs[k], L.inPoint));
            }
        } else if (cfg.animate) {
            AEMCP.fail("'animate' needs a selector (selector:false was given).");
        }
        return { index: idx, animated: animated };
    }

    /* ------------------------------------------------------------ geometry helpers */
    function setAnchorCenter(L, t) {
        var r = L.sourceRectAtTime(t, false);
        var ap = L.property("ADBE Transform Group").property("ADBE Anchor Point");
        if (ap.numKeys > 0) { return false; }
        var cur = ap.value, v = [r.left + r.width / 2, r.top + r.height / 2];
        if (cur.length > 2) { v.push(cur[2]); }
        ap.setValue(v);
        return true;
    }
    function setPosition(L, pos) {
        var p = L.property("ADBE Transform Group").property("ADBE Position");
        if (p.dimensionsSeparated) {
            L.property("ADBE Transform Group").property("ADBE Position_0").setValue(pos[0]);
            L.property("ADBE Transform Group").property("ADBE Position_1").setValue(pos[1]);
            return;
        }
        p.setValue(AEMCP.fromJSONValue(p, pos));
    }
    /** Bezier arc/ellipse. Angles in degrees, 0 = 12 o'clock, clockwise. */
    function arcShape(cx, cy, rx, ry, a0, a1, closed) {
        var span = a1 - a0, segs = Math.max(1, Math.ceil(Math.abs(span) / 90 - 1e-9)), step = span / segs;
        var k = 4 / 3 * Math.tan((step * Math.PI / 180) / 4);
        var vs = [], ins = [], outs = [], i;
        var n = closed ? segs : segs + 1;
        for (i = 0; i < n; i++) {
            var a = (a0 + step * i) * Math.PI / 180;
            vs.push([cx + rx * Math.sin(a), cy - ry * Math.cos(a)]);
            var tx = rx * Math.cos(a) * k, ty = ry * Math.sin(a) * k;
            ins.push([-tx, -ty]);
            outs.push([tx, ty]);
        }
        if (!closed) { ins[0] = [0, 0]; outs[n - 1] = [0, 0]; }
        var s = new Shape();
        s.vertices = vs; s.inTangents = ins; s.outTangents = outs; s.closed = !!closed;
        return s;
    }

    /* ------------------------------------------------------------ property tree copy (point <-> box conversion) */
    function resolvePath(L, path) { var p = L; for (var i = 0; i < path.length; i++) { p = p.property(path[i]); } return p; }
    function copyLeaf(s, d) {
        if (!d || s.propertyValueType === PropertyValueType.NO_VALUE) { return; }
        try {
            if (s.numKeys > 0) {
                for (var k = 1; k <= s.numKeys; k++) { d.setValueAtTime(s.keyTime(k), s.keyValue(k)); }
                for (k = 1; k <= s.numKeys; k++) {
                    try { d.setInterpolationTypeAtKey(k, s.keyInInterpolationType(k), s.keyOutInterpolationType(k)); } catch (e1) {}
                    try { d.setTemporalEaseAtKey(k, s.keyInTemporalEase(k), s.keyOutTemporalEase(k)); } catch (e2) {}
                }
            } else {
                d.setValue(s.value);
            }
        } catch (e) {}
        try { if (s.canSetExpression && s.expression) { d.expression = s.expression; d.expressionEnabled = s.expressionEnabled; } } catch (e3) {}
    }
    function copyGroup(src, dstL, dstPath) {
        for (var i = 1; i <= src.numProperties; i++) {
            var s = src.property(i), dg = resolvePath(dstL, dstPath), d = null;
            if (s.propertyType === PropertyType.PROPERTY) {
                if (src.matchName === "ADBE Text Animator Properties") {
                    if (!s.canSetExpression) { continue; }
                    try { d = dg.addProperty(s.matchName); } catch (e0) { d = null; }
                } else {
                    try { d = dg.property(s.matchName); } catch (e1) { d = null; }
                    if (!d) { try { d = dg.property(i); } catch (e2) { d = null; } }
                }
                copyLeaf(s, d);
                continue;
            }
            if (dg.propertyType === PropertyType.INDEXED_GROUP) {
                try { d = dg.addProperty(s.matchName); } catch (e3) { d = null; }
                if (d) {
                    try { d.name = s.name; } catch (e4) {}
                    try { d.enabled = s.enabled; } catch (e5) {}
                    if (s.matchName === "ADBE Mask Atom") {
                        try { d.maskMode = s.maskMode; d.inverted = s.inverted; } catch (e6) {}
                    }
                }
            } else {
                try { d = dg.property(s.matchName); } catch (e7) { d = null; }
            }
            if (d) { copyGroup(s, dstL, dstPath.concat([d.propertyIndex])); }
        }
    }
    /** Re-create a text layer as box (toBox) or point text, copying style, transform, masks, effects, animators. */
    function convertTextLayer(comp, L, toBox, size, pos, keepOriginal) {
        var t = comp.time, notes = [];
        var st = srcText(L), td = st.value, txt = td.text;
        if (st.numKeys > 0) { notes.push("Source Text keyframes (" + st.numKeys + ") were not copied; only the current text/style."); }
        var r = L.sourceRectAtTime(t, false);
        var N = toBox ? comp.layers.addBoxText(size, txt) : comp.layers.addText(txt);
        var nst = srcText(N), nd = nst.value;
        var j = AEMCP.textDocToJSON(td);
        delete j.text; delete j.boxText; delete j.boxTextSize; delete j.boxTextPos; delete j.pointText;
        if (!j.applyStroke) { delete j.strokeColor; }
        if (!j.applyFill) { delete j.fillColor; }
        delete j.autoLeading;
        if (td.autoLeading) { delete j.leading; }
        var sty = {};
        for (var sk in j) { if (j.hasOwnProperty(sk) && AEMCP.u.indexOf(STYLE_KEYS, sk) >= 0) { sty[sk] = j[sk]; } }
        if (!j.allCaps) { delete sty.allCaps; }
        if (!j.smallCaps) { delete sty.smallCaps; }
        try { applyStyle(nd, prepStyle(sty, notes)); } catch (eS) { notes.push("Some style fields could not be copied: " + (eS.message || eS.toString())); }
        try {
            if (typeof nd.characterRange === "function" && txt.length) {
                nd.characterRange(0, txt.length).pasteFrom(td.characterRange(0, txt.length));
            }
        } catch (eP) {}
        if (toBox) {
            try { nd.boxTextPos = pos || [r.left + r.width / 2 - size[0] / 2, r.top + r.height / 2 - size[1] / 2]; } catch (eB) {}
        }
        nst.setValue(nd);
        // layer attributes
        try { if (L.threeDLayer) { N.threeDLayer = true; } } catch (e1) {}
        try { N.startTime = L.startTime; N.inPoint = L.inPoint; N.outPoint = L.outPoint; } catch (e2) {}
        try { N.blendingMode = L.blendingMode; N.motionBlur = L.motionBlur; N.shy = L.shy; N.label = L.label; N.comment = L.comment; } catch (e3) {}
        try { if (L.parent) { N.parent = L.parent; } } catch (e4) {}
        var groups = ["ADBE Mask Parade", "ADBE Effect Parade", "ADBE Transform Group"];
        for (var g = 0; g < groups.length; g++) {
            try { copyGroup(L.property(groups[g]), N, [N.property(groups[g]).propertyIndex]); } catch (eG) { notes.push("Copy of " + groups[g] + " incomplete: " + eG.toString()); }
        }
        var tgroups = ["ADBE Text Path Options", "ADBE Text More Options", "ADBE Text Animators"];
        var tpi = textProps(N).propertyIndex;
        for (g = 0; g < tgroups.length; g++) {
            try { copyGroup(textProps(L).property(tgroups[g]), N, [tpi, textProps(N).property(tgroups[g]).propertyIndex]); } catch (eT) { notes.push("Copy of " + tgroups[g] + " incomplete: " + eT.toString()); }
        }
        var name = L.name;
        N.moveBefore(L);
        if (keepOriginal) { L.enabled = false; L.name = name + " (point original)"; }
        else { L.remove(); }
        N.name = name;
        if (!toBox) { notes.push("Converted to point text: line breaks from box wrapping are gone; adjust position if needed."); }
        return { layer: N, notes: notes };
    }

    /* ============================================================ handlers */

    AEMCP.register("create_text_layer", function (args) {
        var c = AEMCP.getComp(args.comp), notes = [];
        if (args.text === undefined || args.text === null) { AEMCP.fail("'text' is required."); }
        var style = prepStyle(args.style, notes);
        var L = c.layers.addText(normText(args.text));
        var st = srcText(L), td = st.value;
        try { applyStyle(td, style); st.setValue(td); } catch (eS) { L.remove(); throw eS; }
        if (args.name) { L.name = String(args.name); }
        var centered = args.centerAnchor !== false;
        if (centered) { setAnchorCenter(L, c.time); }
        setPosition(L, args.position || [c.width / 2, c.height / 2]);
        return describeText(L, c.time, { anchorCentered: centered, notes: notes.length ? notes : undefined });
    });

    AEMCP.register("create_paragraph_text", function (args) {
        var c = AEMCP.getComp(args.comp), notes = [];
        if (args.text === undefined || args.text === null) { AEMCP.fail("'text' is required."); }
        var size = args.boxSize;
        if (!AEMCP.u.isArray(size) || size.length !== 2 || size[0] <= 0 || size[1] <= 0) { AEMCP.fail("'boxSize' must be [width, height] in pixels (> 0)."); }
        var style = prepStyle(args.style, notes);
        var L = c.layers.addBoxText([Number(size[0]), Number(size[1])], normText(args.text));
        var st = srcText(L), td = st.value;
        try {
            applyStyle(td, style);
            if (args.verticalAlignment) {
                try { td.boxVerticalAlignment = AEMCP.enumValue(BoxVerticalAlignment, args.verticalAlignment, "verticalAlignment"); }
                catch (e) { if (e.aemcp) { throw e; } notes.push("verticalAlignment needs AE 24.6+."); }
            }
            st.setValue(td);
        } catch (eS) { L.remove(); throw eS; }
        if (args.name) { L.name = String(args.name); }
        setPosition(L, args.position || [c.width / 2, c.height / 2]);
        return describeText(L, c.time, { notes: notes.length ? notes : undefined });
    });

    AEMCP.register("set_text_content", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), st = srcText(L);
        if (args.text === undefined || args.text === null) { AEMCP.fail("'text' is required."); }
        var txt = normText(args.text), keyed = false;
        if (has(args, "time")) {
            var t = AEMCP.time(c, args.time), td = st.valueAtTime(t, false);
            td.text = txt;
            st.setValueAtTime(t, td);
            keyed = true;
        } else if (st.numKeys > 0) {
            var td2 = st.valueAtTime(c.time, false);
            td2.text = txt;
            st.setValueAtTime(c.time, td2);
            keyed = true;
        } else {
            var td3 = st.value;
            td3.text = txt;
            st.setValue(td3);
        }
        return describeText(L, has(args, "time") ? AEMCP.time(c, args.time) : c.time, { keyframed: keyed, sourceTextKeys: st.numKeys });
    });

    AEMCP.register("set_text_style", function (args) {
        var c = AEMCP.getComp(args.comp), notes = [];
        var layers = AEMCP.getLayers(c, args.layers !== undefined ? args.layers : args.layer);
        var style = prepStyle(args.style, notes);
        if (!styleKeys(style).length) { AEMCP.fail("'style' needs at least one field. Valid: " + STYLE_KEYS.join(", ")); }
        var range = args.range, out = [], i;
        for (i = 0; i < layers.length; i++) {
            if (!(layers[i] instanceof TextLayer)) { AEMCP.fail("Layer '" + layers[i].name + "' is not a text layer."); }
        }
        function applyTo(td) {
            if (range) {
                if (typeof td.characterRange !== "function") { AEMCP.fail("Styling a character range needs After Effects 24.3 or newer (TextDocument.characterRange)."); }
                var len = String(td.text).length, s = Number(range.start || 0), e = range.end === undefined || range.end === null || range.end < 0 ? len : Number(range.end);
                if (s < 0 || s >= len || e <= s || e > len) { AEMCP.fail("range must satisfy 0 <= start < end <= " + len + " (text length). Got start=" + s + ", end=" + e + "."); }
                var cr;
                try { cr = td.characterRange(s, e); } catch (eR) { AEMCP.fail("characterRange(" + s + "," + e + ") failed: " + eR.toString()); }
                applyStyle(cr, style);
            } else {
                applyStyle(td, style);
            }
            return td;
        }
        for (i = 0; i < layers.length; i++) {
            var L = layers[i], st = srcText(L), k, mode;
            if (has(args, "time")) {
                var t = AEMCP.time(c, args.time);
                st.setValueAtTime(t, applyTo(st.valueAtTime(t, false)));
                mode = "keyframe at " + r2(t);
            } else if (st.numKeys > 0) {
                for (k = 1; k <= st.numKeys; k++) { st.setValueAtKey(k, applyTo(st.keyValue(k))); }
                mode = "all " + st.numKeys + " Source Text keyframes";
            } else {
                st.setValue(applyTo(st.value));
                mode = "static";
            }
            out.push({ index: L.index, name: L.name, applied: mode, textDocument: docSummary(st.valueAtTime(has(args, "time") ? AEMCP.time(c, args.time) : c.time, false)) });
        }
        return { count: out.length, layers: out, range: range || null, notes: notes.length ? notes : undefined };
    });

    AEMCP.register("get_text_info", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), st = srcText(L);
        var t = has(args, "time") ? AEMCP.time(c, args.time) : c.time;
        var td = st.valueAtTime(t, false), i;
        var o = { layer: AEMCP.describeLayer(L), time: r2(t), textDocument: docInfo(td), bounds: bounds(L, t) };
        if (st.numKeys > 0) {
            o.sourceTextKeys = [];
            for (i = 1; i <= Math.min(st.numKeys, 100); i++) { o.sourceTextKeys.push({ time: r2(st.keyTime(i)), text: st.keyValue(i).text }); }
        }
        if (st.expression) { o.sourceTextExpression = st.expression; }
        var g = animGroup(L);
        o.animators = [];
        for (i = 1; i <= g.numProperties; i++) { o.animators.push(describeAnimator(g.property(i))); }
        var po = textProps(L).property("ADBE Text Path Options"), pathIdx = po.property("ADBE Text Path").value;
        o.pathOptions = { path: pathIdx, maskName: null };
        if (pathIdx > 0) {
            try { o.pathOptions.maskName = L.property("ADBE Mask Parade").property(pathIdx).name; } catch (e) {}
            o.pathOptions.reversePath = !!po.property("ADBE Text Reverse Path").value;
            o.pathOptions.perpendicular = !!po.property("ADBE Text Perpendicular To Path").value;
            o.pathOptions.forceAlignment = !!po.property("ADBE Text Force Align Path").value;
            o.pathOptions.firstMargin = po.property("ADBE Text First Margin").value;
            o.pathOptions.lastMargin = po.property("ADBE Text Last Margin").value;
        }
        var mo = textProps(L).property("ADBE Text More Options");
        o.moreOptions = {
            anchorPointGrouping: GROUPING[mo.property("ADBE Text Anchor Point Option").value - 1],
            groupingAlignment: AEMCP.toJSONValue(mo.property("ADBE Text Anchor Point Align").value),
            fillAndStroke: FILLSTROKE[mo.property("ADBE Text Render Order").value - 1]
        };
        try { o.perCharacter3D = L.threeDPerChar; } catch (e2) {}
        if (args.styleRuns) { o.styleRuns = styleRuns(td, 1000); }
        return o;
    }, { undo: false });

    AEMCP.register("list_fonts", function (args) {
        var fonts = flatFonts(), q = args.search ? u.norm(args.search) : "", fam = args.family ? u.norm(args.family) : "";
        var limit = args.limit || 100, offset = args.offset || 0, match = [], i, f;
        for (i = 0; i < fonts.length; i++) {
            f = fonts[i];
            if (fam && u.norm(f.familyName) !== fam) { continue; }
            if (q && (u.norm(f.familyName) + "|" + u.norm(f.styleName) + "|" + u.norm(f.postScriptName) + "|" + u.norm(f.fullName)).indexOf(q) < 0) { continue; }
            match.push(f);
        }
        if (args.familiesOnly) {
            var fams = {}, order = [];
            for (i = 0; i < match.length; i++) {
                f = match[i];
                if (!fams[f.familyName]) { fams[f.familyName] = []; order.push(f.familyName); }
                fams[f.familyName].push(f.styleName);
            }
            var outF = [];
            for (i = offset; i < order.length && outF.length < limit; i++) { outF.push({ family: order[i], styles: fams[order[i]] }); }
            return { totalFonts: fonts.length, matchingFamilies: order.length, returned: outF.length, offset: offset, families: outF };
        }
        var out = [];
        for (i = offset; i < match.length && out.length < limit; i++) { out.push(fontJSON(match[i])); }
        return { totalFonts: fonts.length, matching: match.length, returned: out.length, offset: offset, fonts: out };
    }, { undo: false });

    AEMCP.register("find_font", function (args) {
        var q = args.query || AEMCP.u.trim((args.family || "") + " " + (args.style || ""));
        if (!q) { AEMCP.fail("Give 'query' (e.g. 'Montserrat Bold') or 'family' (+ optional 'style')."); }
        var ranked = rankFonts(q, args.limit || 6);
        if (!ranked.list.length) { return { query: q, found: false, best: null, alternatives: [], hint: "No similar font installed. Use list_fonts to browse." }; }
        var best = ranked.list[0];
        return {
            query: q, found: best.score >= 300, exact: best.score >= 800,
            best: u.extend(fontJSON(best.f), { score: Math.round(best.score) }),
            alternatives: AEMCP.u.map(ranked.list.slice(1), function (x) { return u.extend(fontJSON(x.f), { score: Math.round(x.score) }); }),
            hint: best.score >= 300 ? "Use best.postScriptName as style.font." : "No good match; these are the closest fonts."
        };
    }, { undo: false });

    AEMCP.register("add_text_animator", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var res = buildAnimator(c, L, { name: args.name, properties: args.properties, selector: args.selector, animate: args.animate });
        return { layer: { index: L.index, name: L.name }, animator: describeAnimator(animByIndex(L, res.index)), animated: res.animated };
    });

    AEMCP.register("add_wiggly_selector", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var anim = getAnimator(L, args.animator, true), idx = anim.propertyIndex;
        var sel = anim.property("ADBE Text Selectors").addProperty(SEL_TYPES.wiggly), sIdx = sel.propertyIndex;
        sel = animByIndex(L, idx).property("ADBE Text Selectors").property(sIdx);
        var cfg = {};
        var keys = ["maxAmount", "minAmount", "wigglesPerSecond", "correlation", "basedOn", "mode", "temporalPhase", "spatialPhase", "lockDimensions", "seed"];
        for (var i = 0; i < keys.length; i++) { if (has(args, keys[i])) { cfg[keys[i]] = args[keys[i]]; } }
        applySelector(c, sel, cfg);
        if (args.name) { animByIndex(L, idx).property("ADBE Text Selectors").property(sIdx).name = String(args.name); }
        return { layer: { index: L.index, name: L.name }, animator: describeAnimator(animByIndex(L, idx)) };
    });

    var PRESETS = ["typewriter", "fade_in_by_character", "fade_in_by_word", "slide_up_by_word", "scale_in_by_character",
        "tracking_in", "blur_in", "random_fade", "wave"];
    AEMCP.register("animate_text_preset", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var preset = String(args.preset || "").toLowerCase();
        if (AEMCP.u.indexOf(PRESETS, preset) < 0) { AEMCP.fail("Unknown preset '" + args.preset + "'. Valid: " + PRESETS.join(", ")); }
        var t0 = has(args, "startTime") ? AEMCP.time(c, args.startTime) : L.inPoint;
        var dur = has(args, "duration") ? AEMCP.time(c, args.duration) : (preset === "typewriter" ? 2 : 1);
        if (dur <= 0) { AEMCP.fail("'duration' must be > 0."); }
        var ease = args.ease;
        var removed = 0;
        if (args.replaceExisting) {
            var g = animGroup(L);
            while (g.numProperties) { g.property(g.numProperties).remove(); removed++; g = animGroup(L); }
        }
        var basedOn = args.basedOn;
        var amt = args.amount;
        var name = args.name || ("MCP " + preset);
        var ramp = function (props, defBased) {
            return { name: name, properties: props,
                selector: { basedOn: basedOn || defBased, shape: "ramp_up", easeLow: 0, easeHigh: 0 },
                animate: { property: "offset", from: -100, to: 100, startTime: t0, duration: dur, ease: ease || "linear" } };
        };
        var cfg;
        if (preset === "typewriter") {
            cfg = { name: name, properties: { opacity: 0 }, selector: { basedOn: basedOn || "characters", shape: "square", smoothness: 0 },
                animate: { property: "start", from: 0, to: 100, startTime: t0, duration: dur, ease: ease || "linear" } };
        } else if (preset === "fade_in_by_character") {
            cfg = ramp({ opacity: 0 }, "characters");
        } else if (preset === "fade_in_by_word") {
            cfg = ramp({ opacity: 0 }, "words");
        } else if (preset === "slide_up_by_word") {
            cfg = ramp({ position: [0, amt === undefined ? 60 : amt, 0], opacity: 0 }, "words");
        } else if (preset === "scale_in_by_character") {
            cfg = ramp({ scale: amt === undefined ? 0 : amt, opacity: 0 }, "characters");
        } else if (preset === "blur_in") {
            cfg = ramp({ blur: amt === undefined ? 30 : amt, opacity: 0 }, "characters");
        } else if (preset === "random_fade") {
            cfg = { name: name, properties: { opacity: 0 }, selector: { basedOn: basedOn || "characters", shape: "square", randomize: true, seed: args.seed || 0 },
                animate: { property: "start", from: 0, to: 100, startTime: t0, duration: dur, ease: ease || "linear" } };
        } else if (preset === "tracking_in") {
            var tr = amt === undefined ? 40 : amt;
            cfg = { name: name, properties: {
                tracking: { keys: [{ time: t0, value: tr }, { time: t0 + dur, value: 0 }] },
                opacity: { keys: [{ time: t0, value: 0 }, { time: t0 + Math.min(dur, Math.max(dur * 0.6, 0.01)), value: 100 }] } },
                selector: { basedOn: basedOn || "characters" } };
        } else if (preset === "wave") {
            var amp = amt === undefined ? 20 : amt;
            var freq = args.frequency === undefined ? 1 : Number(args.frequency);
            var spread = args.spread === undefined ? 0.5 : Number(args.spread);
            cfg = { name: name, properties: { position: [0, -amp, 0] },
                selector: { type: "expression", basedOn: basedOn || "characters",
                    amountExpression: "// MCP wave\nvar t = Math.max(0, time - " + r2(t0) + ");\nmul(selectorValue, Math.sin(2 * Math.PI * " + freq + " * t + textIndex * " + spread + "));" } };
        }
        var res = buildAnimator(c, L, cfg);
        // ease for property-keyed presets
        if (preset === "tracking_in") {
            try {
                var props = animByIndex(L, res.index).property("ADBE Text Animator Properties");
                var trk = props.property("ADBE Text Tracking Amount");
                twoKeysEaseOnly(trk, ease || "easy_ease_in");
            } catch (eE) {}
        }
        if (preset === "scale_in_by_character") {
            try { textProps(L).property("ADBE Text More Options").property("ADBE Text Anchor Point Align").setValue([0, -50]); } catch (eA) {}
        }
        var anim = animByIndex(L, res.index), sel = anim.property("ADBE Text Selectors");
        var warn;
        if (preset === "wave") {
            try { var ex = findLeaf(sel.property(1), "ADBE Text Expressible Amount"); if (ex.expressionError) { warn = ex.expressionError; } } catch (eW) {}
        }
        return { layer: { index: L.index, name: L.name }, preset: preset, startTime: r2(t0), duration: preset === "wave" ? null : r2(dur),
            removedAnimators: removed, animators: [describeAnimator(anim)], expressionError: warn };
    });
    /** Re-ease the first/last keyframe of an already keyed property. */
    function twoKeysEaseOnly(prop, ease) {
        if (prop.numKeys < 2) { return; }
        var t0 = prop.keyTime(1), t1 = prop.keyTime(prop.numKeys), v0 = prop.keyValue(1), v1 = prop.keyValue(prop.numKeys);
        twoKeys(prop, t0, v0, t1, v1, ease);
    }

    AEMCP.register("set_source_text_keyframes", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), st = srcText(L), notes = [];
        if (!AEMCP.u.isArray(args.keys) || !args.keys.length) { AEMCP.fail("'keys' must be a non-empty array of {time, text}."); }
        var removed = 0;
        if (args.clearExisting) { while (st.numKeys) { st.removeKey(st.numKeys); removed++; } }
        var out = [];
        for (var i = 0; i < args.keys.length; i++) {
            var k = args.keys[i];
            if (k.text === undefined || k.time === undefined) { AEMCP.fail("keys[" + i + "] needs 'time' and 'text'."); }
            var t = AEMCP.time(c, k.time), td = st.valueAtTime(t, false);
            td.text = normText(k.text);
            if (k.style) { applyStyle(td, prepStyle(k.style, notes)); }
            st.setValueAtTime(t, td);
            out.push({ time: r2(t), text: String(k.text) });
        }
        return { layer: { index: L.index, name: L.name }, removedKeys: removed, numKeys: st.numKeys, keys: out,
            note: "Source Text keyframes are always hold keyframes.", notes: notes.length ? notes : undefined };
    });

    AEMCP.register("replace_text", function (args) {
        if (args.find === undefined || args.find === null || args.find === "") { AEMCP.fail("'find' is required."); }
        var repl = args.replace === undefined || args.replace === null ? "" : String(args.replace);
        var flags = "g" + (args.caseSensitive === false ? "i" : "");
        var re;
        if (args.regex) {
            try { re = new RegExp(String(args.find), flags); } catch (eR) { AEMCP.fail("Bad regex: " + eR.toString()); }
        } else {
            re = new RegExp(String(args.find).replace(/([.*+?^${}()|\[\]\/\\])/g, "\\$1"), flags);
        }
        var comps = [], i, j;
        if (args.comp !== undefined && args.comp !== null && args.comp !== "") { comps.push(AEMCP.getComp(args.comp)); }
        else { for (i = 1; i <= app.project.numItems; i++) { if (app.project.item(i) instanceof CompItem) { comps.push(app.project.item(i)); } } }
        var changed = [], total = 0;
        function rep(s) {
            s = String(s);
            re.lastIndex = 0;
            var m = s.match(re), n = m ? m.length : 0;
            re.lastIndex = 0;
            if (!n) { return { text: s, n: 0 }; }
            var r = args.regex ? s.replace(re, repl) : s.replace(re, function () { return repl; });
            re.lastIndex = 0;
            return { text: r, n: n };
        }
        for (i = 0; i < comps.length; i++) {
            var c = comps[i];
            var layers = args.layers ? AEMCP.getLayers(c, args.layers) : AEMCP.getLayers(c, "all");
            for (j = 0; j < layers.length; j++) {
                var L = layers[j];
                if (!(L instanceof TextLayer)) { continue; }
                var st = srcText(L), n = 0, before, after, k, r;
                if (st.numKeys > 0) {
                    before = st.keyValue(1).text;
                    for (k = 1; k <= st.numKeys; k++) {
                        var tdk = st.keyValue(k);
                        r = rep(tdk.text);
                        if (r.n) { n += r.n; if (!args.dryRun) { tdk.text = r.text; st.setValueAtKey(k, tdk); } }
                        if (k === 1) { after = r.text; }
                    }
                } else {
                    var td = st.value;
                    before = td.text;
                    r = rep(td.text);
                    after = r.text;
                    n = r.n;
                    if (n && !args.dryRun) { td.text = r.text; st.setValue(td); }
                }
                if (n) {
                    total += n;
                    changed.push({ comp: c.name, layerIndex: L.index, layer: L.name, replacements: n, before: before, after: after,
                        keyframes: st.numKeys || undefined });
                }
            }
        }
        return { dryRun: !!args.dryRun, compsSearched: comps.length, layersChanged: changed.length, replacements: total, changed: changed };
    });

    AEMCP.register("text_to_shapes", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var cmd = 0;
        try { cmd = app.findMenuCommandId("Create Shapes from Text"); } catch (e) { cmd = 0; }
        if (!cmd) { AEMCP.fail("The 'Create Shapes from Text' menu command was not found in this After Effects version/language."); }
        var before = {}, i;
        for (i = 1; i <= c.numLayers; i++) { before[c.layer(i).id] = true; c.layer(i).selected = false; }
        L.selected = true;
        c.openInViewer();
        try { if (app.activeViewer) { app.activeViewer.setActive(); } } catch (eV) {}
        if (app.project.activeItem !== c) { AEMCP.fail("Could not make comp '" + c.name + "' active in the viewer."); }
        app.executeCommand(cmd);
        var made = [];
        for (i = 1; i <= c.numLayers; i++) { if (!before[c.layer(i).id]) { made.push(c.layer(i)); } }
        if (!made.length) { AEMCP.fail("Create Shapes from Text produced no layer (the comp viewer may not have focus). Try again with the comp open."); }
        if (args.name && made.length === 1) { made[0].name = String(args.name); }
        var textInfo = null;
        if (args.deleteTextLayer) { L.remove(); }
        else { textInfo = { index: L.index, name: L.name, enabled: L.enabled }; }
        return { shapeLayers: AEMCP.u.map(made, function (x) { return AEMCP.describeLayer(x); }), textLayer: textInfo, textLayerDeleted: !!args.deleteTextLayer };
    });

    AEMCP.register("set_text_path", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var masks = L.property("ADBE Mask Parade"), po = textProps(L).property("ADBE Text Path Options");
        var idx = 0, created = null, i;
        if (args.remove) {
            po.property("ADBE Text Path").setValue(0);
            return { layer: { index: L.index, name: L.name }, path: 0, removed: true };
        }
        if (args.shape) {
            var ap = L.property("ADBE Transform Group").property("ADBE Anchor Point").value;
            var ctr = args.center || [ap[0], ap[1]];
            var r = L.sourceRectAtTime(c.time, false), s;
            var shape = String(args.shape).toLowerCase();
            if (shape === "circle") {
                var rad = args.radius || Math.max(50, r.width / (2 * Math.PI) * 1.3);
                var sa = args.startAngle === undefined ? 270 : Number(args.startAngle);
                s = arcShape(ctr[0], ctr[1], rad, rad, sa, sa + 360, true);
            } else if (shape === "ellipse") {
                var sz = args.size || [r.width * 1.2, r.width * 0.6];
                var sa2 = args.startAngle === undefined ? 270 : Number(args.startAngle);
                s = arcShape(ctr[0], ctr[1], sz[0] / 2, sz[1] / 2, sa2, sa2 + 360, true);
            } else if (shape === "arc") {
                var rad2 = args.radius || Math.max(100, r.width);
                var a0 = args.startAngle === undefined ? -60 : Number(args.startAngle), a1 = args.endAngle === undefined ? 60 : Number(args.endAngle);
                if (a1 === a0) { AEMCP.fail("endAngle must differ from startAngle."); }
                s = arcShape(ctr[0], ctr[1] + rad2, rad2, rad2, a0, a1, false);
            } else if (shape === "line") {
                var pts = args.points || [[ctr[0] - Math.max(r.width, 100) * 0.6, ctr[1]], [ctr[0] + Math.max(r.width, 100) * 0.6, ctr[1]]];
                s = new Shape(); s.vertices = pts; s.closed = false;
            } else if (shape === "custom") {
                if (!args.points) { AEMCP.fail("shape 'custom' needs 'points' ([[x,y],...]) and optional inTangents/outTangents/closed."); }
                s = new Shape(); s.vertices = args.points;
                if (args.inTangents) { s.inTangents = args.inTangents; }
                if (args.outTangents) { s.outTangents = args.outTangents; }
                s.closed = !!args.closed;
            } else {
                AEMCP.fail("Unknown shape '" + args.shape + "'. Valid: circle, ellipse, arc, line, custom");
            }
            var m = masks.addProperty("ADBE Mask Atom");
            idx = m.propertyIndex;
            m = L.property("ADBE Mask Parade").property(idx);
            m.property("ADBE Mask Shape").setValue(s);
            m.maskMode = MaskMode.NONE;
            m.name = args.maskName || ("Text Path " + shape);
            created = m.name;
        } else if (args.mask !== undefined && args.mask !== null) {
            if (typeof args.mask === "number") { idx = args.mask; }
            else {
                for (i = 1; i <= masks.numProperties; i++) { if (masks.property(i).name.toLowerCase() === String(args.mask).toLowerCase()) { idx = i; } }
            }
            if (idx < 1 || idx > masks.numProperties) {
                var mn = [];
                for (i = 1; i <= masks.numProperties; i++) { mn.push(i + ": " + masks.property(i).name); }
                AEMCP.fail("Mask '" + args.mask + "' not found on '" + L.name + "'. Masks: " + (mn.length ? mn.join(", ") : "none") + ". Or pass 'shape' to create one.");
            }
            if (args.maskModeNone !== false) { try { masks.property(idx).maskMode = MaskMode.NONE; } catch (eM) {} }
        } else {
            if (!masks.numProperties) { AEMCP.fail("Layer has no masks. Pass 'shape' (circle, ellipse, arc, line, custom) to create one, or 'mask' to use an existing one."); }
            idx = masks.numProperties;
        }
        po = textProps(L).property("ADBE Text Path Options");
        po.property("ADBE Text Path").setValue(idx);
        po = textProps(L).property("ADBE Text Path Options");
        if (has(args, "reverse")) { po.property("ADBE Text Reverse Path").setValue(args.reverse ? 1 : 0); }
        if (has(args, "perpendicular")) { po.property("ADBE Text Perpendicular To Path").setValue(args.perpendicular ? 1 : 0); }
        if (has(args, "forceAlignment")) { po.property("ADBE Text Force Align Path").setValue(args.forceAlignment ? 1 : 0); }
        if (has(args, "firstMargin")) { po.property("ADBE Text First Margin").setValue(Number(args.firstMargin)); }
        if (has(args, "lastMargin")) { po.property("ADBE Text Last Margin").setValue(Number(args.lastMargin)); }
        return { layer: { index: L.index, name: L.name }, path: idx, mask: L.property("ADBE Mask Parade").property(idx).name, createdMask: created,
            pathOptions: {
                reversePath: !!po.property("ADBE Text Reverse Path").value, perpendicular: !!po.property("ADBE Text Perpendicular To Path").value,
                forceAlignment: !!po.property("ADBE Text Force Align Path").value, firstMargin: po.property("ADBE Text First Margin").value,
                lastMargin: po.property("ADBE Text Last Margin").value }, bounds: bounds(L, c.time) };
    });

    AEMCP.register("set_text_box", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), notes = [];
        var st = srcText(L), td = st.value, isBox = !!td.boxText;
        var mode = args.mode || (args.boxSize ? "box" : (isBox ? "box" : "point"));
        if (mode !== "box" && mode !== "point") { AEMCP.fail("'mode' must be 'box' or 'point'."); }
        var size = args.boxSize;
        if (size && (!AEMCP.u.isArray(size) || size.length !== 2 || size[0] <= 0 || size[1] <= 0)) { AEMCP.fail("'boxSize' must be [width, height] > 0."); }
        var converted = false;
        if (mode === "box" && !isBox) {
            if (!size) {
                var r = L.sourceRectAtTime(c.time, false);
                size = [Math.ceil(r.width + 20), Math.ceil(r.height + 20)];
            }
            var res = convertTextLayer(c, L, true, size, args.boxPosition, !!args.keepOriginal);
            L = res.layer; notes = notes.concat(res.notes); converted = true;
        } else if (mode === "point" && isBox) {
            var res2 = convertTextLayer(c, L, false, null, null, !!args.keepOriginal);
            L = res2.layer; notes = notes.concat(res2.notes); converted = true;
        }
        if (mode === "box") {
            st = srcText(L); td = st.value;
            if (size && !converted) { td.boxTextSize = [Number(size[0]), Number(size[1])]; }
            if (args.boxPosition && !converted) {
                try { td.boxTextPos = args.boxPosition; } catch (eP) { notes.push("boxPosition needs AE 24.3+."); }
            }
            if (args.verticalAlignment) {
                try { td.boxVerticalAlignment = AEMCP.enumValue(BoxVerticalAlignment, args.verticalAlignment, "verticalAlignment"); }
                catch (eV) { if (eV.aemcp) { throw eV; } notes.push("verticalAlignment needs AE 24.6+."); }
            }
            if (args.autoFit) {
                try { td.boxAutoFitPolicy = AEMCP.enumValue(BoxAutoFitPolicy, args.autoFit, "autoFit"); }
                catch (eA) { if (eA.aemcp) { throw eA; } notes.push("autoFit needs AE 24.6+."); }
            }
            if (has(args, "insetSpacing")) {
                try { td.boxInsetSpacing = Number(args.insetSpacing); } catch (eI) { notes.push("insetSpacing needs AE 24.6+."); }
            }
            st.setValue(td);
        }
        return describeText(L, c.time, { converted: converted, notes: notes.length ? notes : undefined });
    });

    AEMCP.register("remove_text_animator", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), g = animGroup(L), removed = [];
        if (args.animator === "all") {
            while (g.numProperties) { removed.push(g.property(g.numProperties).name); g.property(g.numProperties).remove(); g = animGroup(L); }
        } else {
            var a = getAnimator(L, args.animator, false);
            removed.push(a.name);
            a.remove();
        }
        return { layer: { index: L.index, name: L.name }, removed: removed, remaining: animGroup(L).numProperties };
    });

    var GROUPING = ["character", "word", "line", "all"];
    var FILLSTROKE = ["per_character_palette", "all_fills_over_all_strokes", "all_strokes_over_all_fills"];
    AEMCP.register("set_text_more_options", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer);
        var mo = textProps(L).property("ADBE Text More Options");
        if (has(args, "anchorPointGrouping")) { mo.property("ADBE Text Anchor Point Option").setValue(enumIdx(GROUPING, args.anchorPointGrouping, "anchorPointGrouping")); }
        if (has(args, "groupingAlignment")) { mo = textProps(L).property("ADBE Text More Options"); mo.property("ADBE Text Anchor Point Align").setValue(args.groupingAlignment); }
        if (has(args, "fillAndStroke")) { mo = textProps(L).property("ADBE Text More Options"); mo.property("ADBE Text Render Order").setValue(enumIdx(FILLSTROKE, args.fillAndStroke, "fillAndStroke")); }
        if (has(args, "perCharacter3D")) {
            try { L.threeDPerChar = !!args.perCharacter3D; } catch (e3) { AEMCP.fail("Could not set per-character 3D: " + e3.toString()); }
        }
        mo = textProps(L).property("ADBE Text More Options");
        var o = { layer: { index: L.index, name: L.name },
            anchorPointGrouping: GROUPING[mo.property("ADBE Text Anchor Point Option").value - 1],
            groupingAlignment: AEMCP.toJSONValue(mo.property("ADBE Text Anchor Point Align").value),
            fillAndStroke: FILLSTROKE[mo.property("ADBE Text Render Order").value - 1] };
        try { o.perCharacter3D = L.threeDPerChar; o.threeD = L.threeDLayer; } catch (e4) {}
        return o;
    });

    AEMCP.register("fit_text_to_width", function (args) {
        var c = AEMCP.getComp(args.comp), L = getTextLayer(c, args.layer), st = srcText(L);
        var w = args.width !== undefined ? Number(args.width) : null, h = args.height !== undefined ? Number(args.height) : null;
        if (!w && !h) { AEMCP.fail("Give 'width' and/or 'height' in pixels (layer space)."); }
        if (st.numKeys > 0) { AEMCP.fail("Source Text is keyframed; fit_text_to_width only works on static text."); }
        var minS = args.minFontSize || 1, maxS = args.maxFontSize || 2000, t = c.time, size0 = st.value.fontSize, size = size0;
        for (var i = 0; i < 4; i++) {
            var r = L.sourceRectAtTime(t, false), ratio = Infinity;
            if (r.width <= 0 || r.height <= 0) { AEMCP.fail("Text has no visible size."); }
            if (w) { ratio = Math.min(ratio, w / r.width); }
            if (h) { ratio = Math.min(ratio, h / r.height); }
            if (Math.abs(ratio - 1) < 0.002) { break; }
            size = Math.max(minS, Math.min(maxS, size * ratio));
            var td = st.value;
            td.fontSize = size;
            st.setValue(td);
        }
        if (args.centerAnchor) { setAnchorCenter(L, t); }
        return describeText(L, t, { fontSizeBefore: r2(size0), fontSizeAfter: r2(st.value.fontSize) });
    });
}());
