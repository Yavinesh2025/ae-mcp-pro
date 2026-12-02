/* scene module - 3D (cameras, lights, materials, renderer), markers, audio and time utilities. ES3 only. */
(function () {
    var U = AEMCP.u;

    /* ------------------------------------------------------------ helpers */
    function r4(n) { return U.round(n, 4); }
    function has(o, k) { return U.has(o, k); }

    /** Find a direct child of a group from a list of candidate matchNames / display names. */
    function findChild(group, candidates) {
        var i, p;
        for (i = 0; i < candidates.length; i++) {
            try { p = group.property(candidates[i]); } catch (e) { p = null; }
            if (p) { return p; }
        }
        for (i = 0; i < candidates.length; i++) {
            p = AEMCP.childProp(group, candidates[i]);
            if (p) { return p; }
        }
        return null;
    }

    /** Set a property value (static, at a time, or at the current time when it already has keys). */
    function setVal(prop, v, t) {
        if (t !== undefined && t !== null) { prop.setValueAtTime(t, v); return; }
        if (prop.numKeys > 0) {
            var c = null;
            try { c = prop.propertyGroup(prop.propertyDepth).containingComp; } catch (e) { c = null; }
            prop.setValueAtTime(c ? c.time : 0, v);
            return;
        }
        prop.setValue(v);
    }

    /** Leaf values of a group as {displayName: value}. */
    function groupValues(group) {
        var o = {};
        if (!group) { return o; }
        for (var i = 1; i <= group.numProperties; i++) {
            var p = group.property(i);
            if (!AEMCP.isLeaf(p) || p.propertyValueType === PropertyValueType.NO_VALUE) { continue; }
            try {
                if (p.propertyValueType === PropertyValueType.LAYER_INDEX) { continue; }
                var v = AEMCP.toJSONValue(p.value);
                if (typeof v === "number") { v = r4(v); }
                if (p.propertyValueType === PropertyValueType.COLOR) { v = AEMCP.hex(p.value); }
                o[p.name] = v;
                if (p.numKeys > 0) { o[p.name + " (keys)"] = p.numKeys; }
            } catch (e) {}
        }
        return o;
    }

    /** Convert a user value for an option property (booleans, enum names via map, colors). */
    function optValue(prop, v, enumMap, key) {
        if (enumMap && typeof v === "string") {
            var n = U.norm(v), k;
            for (k in enumMap) { if (enumMap.hasOwnProperty(k) && U.norm(k) === n) { return enumMap[k]; } }
            AEMCP.fail("Bad value '" + v + "' for " + key + ". Valid: " + U.keys(enumMap).join(", "));
        }
        if (typeof v === "boolean") { return v ? 1 : 0; }
        return AEMCP.fromJSONValue(prop, v);
    }

    /**
     * Apply named options to a property group.
     * keyMap: { argKey: { c: [candidate matchNames/names], e: enumMap? } }
     * extra: free-form { "Display Name or matchName": value }
     */
    function applyOptions(group, args, keyMap, extra, t) {
        var applied = [], skipped = [], k;
        function apply(key, prop, v, enumMap) {
            if (!prop) { skipped.push({ option: key, reason: "not available on this layer" }); return; }
            try {
                setVal(prop, optValue(prop, v, enumMap, key), t);
                applied.push(prop.name);
            } catch (e) {
                if (e.aemcp) { throw e; }
                skipped.push({ option: key, reason: String(e.message || e) });
            }
        }
        for (k in keyMap) {
            if (!keyMap.hasOwnProperty(k) || !has(args, k)) { continue; }
            apply(k, findChild(group, keyMap[k].c), args[k], keyMap[k].e);
        }
        if (extra) {
            for (k in extra) {
                if (!extra.hasOwnProperty(k)) { continue; }
                apply(k, AEMCP.childProp(group, k), extra[k], null);
            }
        }
        return { applied: applied, skipped: skipped };
    }

    function tr(L) { return L.property("ADBE Transform Group"); }
    function compOf(L) { return L.containingComp; }
    function isTwoNode(L) {
        try { return L.autoOrient === AutoOrientType.CAMERA_OR_POINT_OF_INTEREST; } catch (e) { return false; }
    }
    function nodeName(L) { return isTwoNode(L) ? "two-node" : "one-node"; }

    function vec3(v, label) {
        if (!U.isArray(v) || v.length < 2) { AEMCP.fail("'" + label + "' must be [x,y] or [x,y,z]."); }
        return [Number(v[0]), Number(v[1]), v.length > 2 ? Number(v[2]) : 0];
    }

    function describeCamera(L) {
        var o = AEMCP.describeLayer(L);
        delete o.transform;
        var t = tr(L);
        o.cameraType = nodeName(L);
        o.position = AEMCP.toJSONValue(t.property("ADBE Position").value);
        o.pointOfInterest = AEMCP.toJSONValue(t.property("ADBE Anchor Point").value);
        o.orientation = AEMCP.toJSONValue(t.property("ADBE Orientation").value);
        o.rotation = [r4(t.property("ADBE Rotate X").value), r4(t.property("ADBE Rotate Y").value), r4(t.property("ADBE Rotate Z").value)];
        o.options = groupValues(L.property("ADBE Camera Options Group"));
        try {
            var c = compOf(L);
            o.focalLengthMm = r4(L.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value * 36 / c.width);
        } catch (e) {}
        return o;
    }

    function brief(L) {
        var t = tr(L), o = { index: L.index, id: L.id, name: L.name, type: AEMCP.layerType(L),
            parent: L.parent ? L.parent.name : null };
        o.position = AEMCP.toJSONValue(t.property("ADBE Position").value);
        try { o.rotation = [r4(t.property("ADBE Rotate X").value), r4(t.property("ADBE Rotate Y").value), r4(t.property("ADBE Rotate Z").value)]; } catch (e) {}
        return o;
    }

    function describeLight(L) {
        var o = AEMCP.describeLayer(L);
        delete o.transform;
        var t = tr(L);
        o.lightType = String(AEMCP.enumName(LightType, L.lightType)).toLowerCase();
        o.position = AEMCP.toJSONValue(t.property("ADBE Position").value);
        o.pointOfInterest = AEMCP.toJSONValue(t.property("ADBE Anchor Point").value);
        var all = groupValues(L.property("ADBE Light Options Group")), opts = {};
        // hide environment-only options unless this is an environment light
        for (var k in all) {
            if (!all.hasOwnProperty(k)) { continue; }
            if (o.lightType !== "environment" && /^Background|^Source/.test(k)) { continue; }
            opts[k] = all[k];
        }
        o.options = opts;
        return o;
    }

    function describeMaterial(L) {
        var o = { index: L.index, name: L.name, threeD: false };
        try { o.threeD = L.threeDLayer; } catch (e) {}
        o.material = groupValues(L.property("ADBE Material Options Group"));
        return o;
    }

    /* ------------------------------------------------------------ cameras */
    var LENS = [15, 20, 24, 28, 35, 50, 80, 135, 200];
    var IRIS = { "Fast Rectangle": 1, "Triangle": 2, "Square": 3, "Pentagon": 4, "Hexagon": 5, "Heptagon": 6,
        "Octagon": 7, "Nonagon": 8, "Decagon": 9 };
    var CAMERA_KEYS = {
        zoom: { c: ["ADBE Camera Zoom", "Zoom"] },
        depthOfField: { c: ["ADBE Camera Depth of Field", "Depth of Field"] },
        focusDistance: { c: ["ADBE Camera Focus Distance", "Focus Distance"] },
        aperture: { c: ["ADBE Camera Aperture", "Aperture"] },
        blurLevel: { c: ["ADBE Camera Blur Level", "Blur Level"] },
        focusAreaWidth: { c: ["ADBE Camera Focus Area Width", "Focus Area Width"] },
        nearFarBlurLevel: { c: ["ADBE Camera Split Blur Level", "Near, Far Blur Level"] },
        irisShape: { c: ["ADBE Iris Shape", "Iris Shape"], e: IRIS },
        irisRotation: { c: ["ADBE Iris Rotation", "Iris Rotation"] },
        irisRoundness: { c: ["ADBE Iris Roundness", "Iris Roundness"] },
        irisAspectRatio: { c: ["ADBE Iris Aspect Ratio", "Iris Aspect Ratio"] },
        irisDiffractionFringe: { c: ["ADBE Iris Diffraction Fringe", "Iris Diffraction Fringe"] },
        highlightGain: { c: ["ADBE Iris Highlight Gain", "ADBE Iris Hightlight Gain", "Highlight Gain"] },
        highlightThreshold: { c: ["ADBE Iris Highlight Threshold", "Highlight Threshold"] },
        highlightSaturation: { c: ["ADBE Iris Hightlight Saturation", "ADBE Iris Highlight Saturation", "Highlight Saturation"] }
    };

    function focalToZoom(comp, mm) { return comp.width * Number(mm) / 36; }
    function parseFocal(v) {
        if (v === undefined || v === null) { return null; }
        var m = String(v).match(/^\s*(\d+(?:\.\d+)?)\s*(mm)?\s*$/i);
        if (!m) { AEMCP.fail("Bad lens preset '" + v + "'. Use one of " + LENS.join(", ") + " (mm) or any focal length number."); }
        return Number(m[1]);
    }

    function getCameraLayer(comp, ref, allowLight) {
        var L;
        if (ref === undefined || ref === null || ref === "") {
            L = comp.activeCamera;
            if (!L) {
                for (var i = 1; i <= comp.numLayers; i++) { if (comp.layer(i) instanceof CameraLayer) { L = comp.layer(i); break; } }
            }
            if (!L) { AEMCP.fail("Comp '" + comp.name + "' has no camera. Create one with create_camera."); }
            return L;
        }
        L = AEMCP.getLayer(comp, ref);
        if (L instanceof CameraLayer) { return L; }
        if (allowLight && L instanceof LightLayer) { return L; }
        AEMCP.fail("Layer '" + L.name + "' is not a camera" + (allowLight ? " or light" : "") + ".");
    }

    AEMCP.register("create_camera", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var w = comp.width, h = comp.height, zoom, focal = null;
        if (has(args, "zoom")) { zoom = Number(args.zoom); }
        else {
            focal = parseFocal(has(args, "preset") ? args.preset : (has(args, "focalLength") ? args.focalLength : 50));
            zoom = focalToZoom(comp, focal);
        }
        var L = comp.layers.addCamera(args.name || "Camera", [w / 2, h / 2]);
        var t = tr(L), opts = L.property("ADBE Camera Options Group");
        opts.property("ADBE Camera Zoom").setValue(zoom);
        var oneNode = !!args.oneNode;
        L.autoOrient = oneNode ? AutoOrientType.NO_AUTO_ORIENT : AutoOrientType.CAMERA_OR_POINT_OF_INTEREST;
        t.property("ADBE Position").setValue(has(args, "position") ? vec3(args.position, "position") : [w / 2, h / 2, -zoom]);
        if (!oneNode) {
            t.property("ADBE Anchor Point").setValue(has(args, "pointOfInterest") ? vec3(args.pointOfInterest, "pointOfInterest") : [w / 2, h / 2, 0]);
        }
        var dof = {};
        if (has(args, "depthOfField")) { dof.depthOfField = args.depthOfField; }
        if (has(args, "focusDistance")) { dof.focusDistance = args.focusDistance; }
        else if (args.depthOfField) { dof.focusDistance = zoom; }
        if (has(args, "aperture")) { dof.aperture = args.aperture; }
        if (has(args, "blurLevel")) { dof.blurLevel = args.blurLevel; }
        var res = applyOptions(opts, dof, CAMERA_KEYS, null);
        var o = describeCamera(L);
        if (focal !== null) { o.lensPresetMm = focal; }
        if (res.skipped.length) { o.skipped = res.skipped; }
        return o;
    });

    AEMCP.register("set_camera_options", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var L = getCameraLayer(comp, args.camera, false);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : undefined;
        var a = U.extend({}, args);
        if (has(args, "focalLength") && !has(args, "zoom")) { a.zoom = focalToZoom(comp, parseFocal(args.focalLength)); }
        var res = applyOptions(L.property("ADBE Camera Options Group"), a, CAMERA_KEYS, args.options, t);
        if (has(args, "cameraType")) {
            L.autoOrient = String(args.cameraType).toLowerCase().indexOf("one") === 0 ? AutoOrientType.NO_AUTO_ORIENT : AutoOrientType.CAMERA_OR_POINT_OF_INTEREST;
            res.applied.push("cameraType");
        }
        var o = describeCamera(L);
        o.applied = res.applied;
        if (res.skipped.length) { o.skipped = res.skipped; }
        return o;
    });

    /* ------------------------------------------------------------ lights */
    var FALLOFF = { "None": 1, "Smooth": 2, "Inverse Square Clamped": 3 };
    var LIGHT_KEYS = {
        intensity: { c: ["ADBE Light Intensity", "Intensity"] },
        color: { c: ["ADBE Light Color", "Color"] },
        coneAngle: { c: ["ADBE Light Cone Angle", "Cone Angle"] },
        coneFeather: { c: ["ADBE Light Cone Feather 2", "Cone Feather"] },
        falloff: { c: ["ADBE Light Falloff Type", "Falloff"], e: FALLOFF },
        radius: { c: ["ADBE Light Falloff Start", "Radius"] },
        falloffDistance: { c: ["ADBE Light Falloff Distance", "Falloff Distance"] },
        castsShadows: { c: ["ADBE Casts Shadows", "Casts Shadows"] },
        shadowDarkness: { c: ["ADBE Light Shadow Darkness", "Shadow Darkness"] },
        shadowDiffusion: { c: ["ADBE Light Shadow Diffusion", "Shadow Diffusion"] },
        backgroundVisible: { c: ["ADBE Light Backgd Visible", "Background Visible"] },
        backgroundOpacity: { c: ["ADBE Light Backgd Opacity", "Background Opacity"] },
        backgroundBlur: { c: ["ADBE Light Backgd Blur", "Background Blur"] }
    };
    function lightTypeValue(name) {
        var n = String(name).toUpperCase();
        if (n === "ENVIRONMENT" && LightType.ENVIRONMENT === undefined) {
            AEMCP.fail("Environment lights need After Effects 24.1+ (this is " + app.version + ").");
        }
        return AEMCP.enumValue(LightType, n, "light type");
    }
    function setLightTransform(L, args) {
        var t = tr(L);
        if (has(args, "position")) { setVal(t.property("ADBE Position"), vec3(args.position, "position")); }
        if (has(args, "pointOfInterest")) {
            var poi = t.property("ADBE Anchor Point");
            if (!isTwoNode(L)) { L.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST; }
            setVal(poi, vec3(args.pointOfInterest, "pointOfInterest"));
        }
    }

    AEMCP.register("create_light", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var type = lightTypeValue(args.type || "point");
        var L = comp.layers.addLight(args.name || "Light", [comp.width / 2, comp.height / 2]);
        L.lightType = type;
        var t = tr(L);
        var typeName = String(AEMCP.enumName(LightType, type)).toLowerCase();
        if (typeName !== "ambient" && typeName !== "environment") {
            t.property("ADBE Position").setValue(has(args, "position") ? vec3(args.position, "position") :
                [comp.width / 2 - comp.width * 0.25, comp.height / 2 - comp.height * 0.4, -comp.width * 0.6]);
            if (typeName === "spot" || typeName === "parallel") {
                try { L.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST; } catch (e0) {}
                t.property("ADBE Anchor Point").setValue(has(args, "pointOfInterest") ? vec3(args.pointOfInterest, "pointOfInterest") : [comp.width / 2, comp.height / 2, 0]);
            }
        }
        var res = applyOptions(L.property("ADBE Light Options Group"), args, LIGHT_KEYS, args.options);
        var o = describeLight(L);
        if (res.skipped.length) { o.skipped = res.skipped; }
        return o;
    });

    AEMCP.register("set_light_options", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var L = AEMCP.getLayer(comp, args.light);
        if (!(L instanceof LightLayer)) { AEMCP.fail("Layer '" + L.name + "' is not a light."); }
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : undefined;
        var applied = [];
        if (has(args, "type")) { L.lightType = lightTypeValue(args.type); applied.push("type"); }
        setLightTransform(L, args);
        var res = applyOptions(L.property("ADBE Light Options Group"), args, LIGHT_KEYS, args.options, t);
        var o = describeLight(L);
        o.applied = applied.concat(res.applied);
        if (res.skipped.length) { o.skipped = res.skipped; }
        return o;
    });

    /* ------------------------------------------------------------ materials */
    var CAST = { "Off": 0, "On": 1, "Only": 2 };
    var MATERIAL_KEYS = {
        castsShadows: { c: ["ADBE Casts Shadows", "Casts Shadows"], e: CAST },
        lightTransmission: { c: ["ADBE Light Transmission", "Light Transmission"] },
        acceptsShadows: { c: ["ADBE Accepts Shadows", "Accepts Shadows"], e: CAST },
        acceptsLights: { c: ["ADBE Accepts Lights", "Accepts Lights"] },
        shadowColor: { c: ["ADBE Shadow Color", "Shadow Color"] },
        appearsInReflections: { c: ["ADBE Appears in Reflections", "Appears in Reflections"] },
        ambient: { c: ["ADBE Ambient Coefficient", "Ambient"] },
        diffuse: { c: ["ADBE Diffuse Coefficient", "Diffuse"] },
        specularIntensity: { c: ["ADBE Specular Coefficient", "Specular Intensity"] },
        shininess: { c: ["ADBE Shininess Coefficient", "Specular Shininess"] },
        metal: { c: ["ADBE Metal Coefficient", "Metal"] },
        reflectionIntensity: { c: ["ADBE Reflection Coefficient", "Reflection Intensity"] },
        reflectionSharpness: { c: ["ADBE Glossiness Coefficient", "Reflection Sharpness"] },
        reflectionRolloff: { c: ["ADBE Fresnel Coefficient", "Reflection Rolloff"] },
        transparency: { c: ["ADBE Transparency Coefficient", "Transparency"] },
        transparencyRolloff: { c: ["ADBE Transp Rolloff", "Transparency Rolloff"] },
        indexOfRefraction: { c: ["ADBE Index of Refraction", "Index of Refraction"] }
    };

    AEMCP.register("set_material_options", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var layers = AEMCP.getLayers(comp, args.layers);
        var t = has(args, "time") ? AEMCP.time(comp, args.time) : undefined;
        var make3D = args.make3D !== false, out = [], skippedLayers = [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            if (L instanceof CameraLayer || L instanceof LightLayer || L.threeDLayer === undefined) {
                skippedLayers.push({ name: L.name, reason: "cameras and lights have no material options" });
                continue;
            }
            if (!L.threeDLayer) {
                if (!make3D) { skippedLayers.push({ name: L.name, reason: "not 3D (pass make3D=true)" }); continue; }
                L.threeDLayer = true;
            }
            var g = L.property("ADBE Material Options Group");
            if (!g) { skippedLayers.push({ name: L.name, reason: "no Material Options group" }); continue; }
            var res = applyOptions(g, args, MATERIAL_KEYS, args.options, t);
            var d = describeMaterial(L);
            d.applied = res.applied;
            if (res.skipped.length) { d.skipped = res.skipped; }
            out.push(d);
        }
        return { comp: comp.name, layers: out, skippedLayers: skippedLayers };
    });

    /* ------------------------------------------------------------ aiming & rigs */
    AEMCP.register("point_camera_at", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var L = getCameraLayer(comp, args.camera, true);
        if (L instanceof LightLayer) {
            var lt = String(AEMCP.enumName(LightType, L.lightType)).toLowerCase();
            if (lt !== "spot" && lt !== "parallel") { AEMCP.fail("A " + lt + " light has no point of interest (only spot and parallel lights do)."); }
        }
        if (!has(args, "target") && !has(args, "point")) { AEMCP.fail("Pass 'target' (a layer) or 'point' ([x,y,z] comp-space)."); }
        var converted = false;
        if (!isTwoNode(L)) { L.autoOrient = AutoOrientType.CAMERA_OR_POINT_OF_INTEREST; converted = true; }
        var poi = tr(L).property("ADBE Anchor Point"), expr, targetName = null;
        if (has(args, "target")) {
            var T = AEMCP.getLayer(comp, args.target);
            if (T === L) { AEMCP.fail("A layer cannot point at itself."); }
            targetName = T.name;
            var ref = "thisComp.layer(\"" + T.name.replace(/\\/g, "\\\\").replace(/"/g, "\\\"") + "\")";
            var src = (T instanceof CameraLayer || T instanceof LightLayer) ? "[0,0,0]" : "L.anchorPoint";
            expr = "var L = " + ref + ";\nvar p = L.toWorld(" + src + ");\nhasParent ? parent.fromWorld(p) : p;";
        } else {
            var pt = vec3(args.point, "point");
            expr = "var p = [" + pt.join(",") + "];\nhasParent ? parent.fromWorld(p) : p;";
        }
        var link = !!args.link, at = has(args, "time") ? AEMCP.time(comp, args.time) : comp.time;
        poi.expression = expr;
        var value = null;
        try { value = poi.valueAtTime(at, false); } catch (e) {}
        if (poi.expressionError) {
            var err = poi.expressionError;
            poi.expression = "";
            AEMCP.fail("Could not compute the target position: " + err);
        }
        if (!link) {
            poi.expression = "";
            if (value) { setVal(poi, value, has(args, "time") ? at : undefined); }
        }
        var o = (L instanceof CameraLayer) ? describeCamera(L) : describeLight(L);
        o.target = targetName || args.point;
        o.linked = link;
        if (converted) { o.note = "Converted to a two-node layer (auto-orient towards point of interest) so it can aim at the target."; }
        return o;
    });

    function makeRig(comp, args, cam) {
        var w = comp.width, h = comp.height;
        var center = has(args, "center") ? vec3(args.center, "center") : [w / 2, h / 2, 0];
        var nul = comp.layers.addNull();
        nul.name = args.rigName || "Camera Control";
        nul.threeDLayer = true;
        tr(nul).property("ADBE Position").setValue(center);
        var created = false;
        if (!cam) {
            var zoom = has(args, "zoom") ? Number(args.zoom) : focalToZoom(comp, parseFocal(has(args, "preset") ? args.preset : 50));
            cam = comp.layers.addCamera(args.name || "Rig Camera", [w / 2, h / 2]);
            cam.property("ADBE Camera Options Group").property("ADBE Camera Zoom").setValue(zoom);
            var dist = has(args, "distance") ? Number(args.distance) : zoom;
            cam.autoOrient = AutoOrientType.NO_AUTO_ORIENT;
            tr(cam).property("ADBE Position").setValue([center[0], center[1], center[2] - dist]);
            created = true;
        }
        // an existing two-node camera stays two-node: its point of interest lives in the parent's space, so it orbits too
        cam.parent = nul;
        try { nul.moveBefore(cam); } catch (e) {}
        return { rig: nul, camera: cam, createdCamera: created };
    }

    AEMCP.register("create_camera_rig", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var cam = has(args, "camera") ? getCameraLayer(comp, args.camera, false) : null;
        var r = makeRig(comp, args, cam);
        return { rig: brief(r.rig), camera: describeCamera(r.camera), createdCamera: r.createdCamera,
            usage: "Rotate the '" + r.rig.name + "' null (X/Y Rotation) to orbit, move it to pan, change the camera Z position to dolly." };
    });

    AEMCP.register("orbit_camera", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var rig = null, cam = null, createdRig = false;
        if (has(args, "rig")) {
            rig = AEMCP.getLayer(comp, args.rig);
            if (rig instanceof CameraLayer) { cam = rig; rig = null; }
        } else if (has(args, "camera")) {
            cam = getCameraLayer(comp, args.camera, false);
        } else {
            for (var i = 1; i <= comp.numLayers; i++) {
                var x = comp.layer(i);
                if (x instanceof CameraLayer) { cam = x; break; }
            }
        }
        if (!rig && cam && cam.parent && cam.parent instanceof AVLayer && cam.parent.nullLayer) { rig = cam.parent; }
        if (!rig) {
            var center = null;
            if (cam && isTwoNode(cam)) { center = AEMCP.toJSONValue(tr(cam).property("ADBE Anchor Point").value); }
            var a = U.extend({}, args);
            if (center && !has(a, "center")) { a.center = center; }
            var made = makeRig(comp, a, cam);
            rig = made.rig; cam = made.camera; createdRig = true;
        }
        if (!rig.threeDLayer) { rig.threeDLayer = true; }
        var axis = String(args.axis || "y").toLowerCase();
        var mn = { x: "ADBE Rotate X", y: "ADBE Rotate Y", z: "ADBE Rotate Z" }[axis];
        if (!mn) { AEMCP.fail("Bad axis '" + args.axis + "'. Valid: x, y, z."); }
        var prop = tr(rig).property(mn);
        var t0 = has(args, "startTime") ? AEMCP.time(comp, args.startTime) : 0;
        var dur = has(args, "duration") ? AEMCP.time(comp, args.duration) : Math.max(comp.duration - t0, 1 / comp.frameRate);
        var deg = has(args, "degrees") ? Number(args.degrees) : 360;
        var v0 = prop.valueAtTime(t0, false);
        prop.setValueAtTime(t0, v0);
        prop.setValueAtTime(t0 + dur, v0 + deg);
        var k1 = prop.nearestKeyIndex(t0), k2 = prop.nearestKeyIndex(t0 + dur);
        var ease = String(args.ease || "linear").toLowerCase();
        if (ease === "linear") {
            prop.setInterpolationTypeAtKey(k1, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            prop.setInterpolationTypeAtKey(k2, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
        } else {
            var e = new KeyframeEase(0, 33.33);
            if (ease === "ease" || ease === "easy_ease" || ease === "ease_out") { prop.setTemporalEaseAtKey(k1, [e], [e]); }
            if (ease === "ease" || ease === "easy_ease" || ease === "ease_in") { prop.setTemporalEaseAtKey(k2, [e], [e]); }
        }
        if (args.loop) { prop.expression = "loopOut(\"offset\")"; }
        return { rig: brief(rig), camera: cam ? brief(cam) : null, createdRig: createdRig,
            axis: axis, degrees: deg, startTime: r4(t0), endTime: r4(t0 + dur), from: r4(v0), to: r4(v0 + deg), loop: !!args.loop };
    });

    /* ------------------------------------------------------------ renderer */
    var RENDERERS = { classic3d: "ADBE Advanced 3d", classic: "ADBE Advanced 3d", advanced3d: "ADBE Calder",
        advanced: "ADBE Calder", cinema4d: "ADBE Ernst", c4d: "ADBE Ernst" };
    var RENDERER_NAMES = { "ADBE Advanced 3d": "classic_3d", "ADBE Calder": "advanced_3d", "ADBE Ernst": "cinema_4d" };
    function rendererInfo(comp) {
        var list = [];
        for (var i = 0; i < comp.renderers.length; i++) {
            list.push({ matchName: comp.renderers[i], name: RENDERER_NAMES[comp.renderers[i]] || comp.renderers[i] });
        }
        return { comp: comp.name, renderer: comp.renderer, rendererName: RENDERER_NAMES[comp.renderer] || comp.renderer, available: list };
    }
    AEMCP.register("set_comp_renderer", function (args) {
        var comp = AEMCP.getComp(args.comp);
        if (!has(args, "renderer")) { return rendererInfo(comp); }
        var want = String(args.renderer), mn = RENDERERS[U.norm(want)] || want;
        var ok = false;
        for (var i = 0; i < comp.renderers.length; i++) { if (comp.renderers[i] === mn) { ok = true; } }
        if (!ok) {
            AEMCP.fail("Renderer '" + want + "' is not available. Valid: classic_3d, advanced_3d, cinema_4d (installed: " +
                comp.renderers.join(", ") + ").");
        }
        comp.renderer = mn;
        return rendererInfo(comp);
    });

    /* ------------------------------------------------------------ markers */
    function markerProp(comp, layerRef) {
        if (layerRef !== undefined && layerRef !== null && layerRef !== "") {
            var L = AEMCP.getLayer(comp, layerRef);
            return { prop: L.property("ADBE Marker"), owner: "layer", layer: L };
        }
        var mp = null;
        try { mp = comp.markerProperty; } catch (e) {}
        if (!mp) { AEMCP.fail("Comp markers need After Effects 14.0+."); }
        return { prop: mp, owner: "comp", layer: null };
    }
    function buildMarker(m) {
        var mv = new MarkerValue(m.comment !== undefined && m.comment !== null ? String(m.comment) : "");
        if (has(m, "duration")) { mv.duration = Number(m.duration); }
        if (has(m, "chapter")) { mv.chapter = String(m.chapter); }
        if (has(m, "url")) { mv.url = String(m.url); }
        if (has(m, "frameTarget")) { mv.frameTarget = String(m.frameTarget); }
        if (has(m, "cuePointName")) { mv.cuePointName = String(m.cuePointName); }
        if (has(m, "label")) {
            var lb = Number(m.label);
            if (lb < 0 || lb > 16) { AEMCP.fail("Marker label must be a color label index 0-16."); }
            try { mv.label = lb; } catch (e1) { AEMCP.fail("Marker labels need After Effects 2020 (17.0)+."); }
        }
        if (has(m, "protectedRegion")) {
            try { mv.protectedRegion = !!m.protectedRegion; } catch (e2) { AEMCP.fail("protectedRegion needs After Effects 16.0+."); }
        }
        if (m.params) {
            try { mv.setParameters(m.params); } catch (e3) {}
        }
        return mv;
    }
    function markerJSON(prop, i, comp) {
        var mv = prop.keyValue(i), t = prop.keyTime(i);
        var o = { index: i, time: r4(t), frame: Math.round(t * comp.frameRate), comment: mv.comment };
        if (mv.duration) { o.duration = r4(mv.duration); }
        if (mv.chapter) { o.chapter = mv.chapter; }
        if (mv.url) { o.url = mv.url; }
        if (mv.frameTarget) { o.frameTarget = mv.frameTarget; }
        if (mv.cuePointName) { o.cuePointName = mv.cuePointName; }
        try { o.label = mv.label; } catch (e) {}
        try { if (mv.protectedRegion) { o.protectedRegion = true; } } catch (e2) {}
        return o;
    }
    function addMarkers(comp, target, list) {
        var added = [];
        for (var i = 0; i < list.length; i++) {
            var m = list[i];
            if (!has(m, "time")) { AEMCP.fail("Marker #" + (i + 1) + " has no 'time'."); }
            var t = AEMCP.time(comp, m.time);
            target.prop.setValueAtTime(t, buildMarker(m));
            added.push(r4(t));
        }
        return added;
    }
    function markerResult(comp, target, added, max) {
        var p = target.prop, list = [], n = p.numKeys;
        for (var i = 1; i <= n && list.length < (max || 50); i++) {
            var mt = p.keyTime(i);
            for (var j = 0; j < added.length; j++) { if (Math.abs(added[j] - mt) < 1e-4) { list.push(markerJSON(p, i, comp)); break; } }
        }
        return { comp: comp.name, owner: target.owner, layer: target.layer ? target.layer.name : undefined,
            added: added.length, totalMarkers: n, markers: list };
    }

    AEMCP.register("add_comp_marker", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var tg = markerProp(comp, null);
        var a = U.extend({}, args);
        if (!has(a, "time")) { a.time = comp.time; }
        return markerResult(comp, tg, addMarkers(comp, tg, [a]));
    });
    AEMCP.register("add_layer_marker", function (args) {
        var comp = AEMCP.getComp(args.comp);
        if (!has(args, "layer")) { AEMCP.fail("'layer' is required."); }
        var tg = markerProp(comp, args.layer);
        var a = U.extend({}, args);
        if (!has(a, "time")) { a.time = comp.time; }
        return markerResult(comp, tg, addMarkers(comp, tg, [a]));
    });
    AEMCP.register("add_markers_bulk", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var tg = markerProp(comp, args.layer);
        if (!U.isArray(args.markers) || !args.markers.length) { AEMCP.fail("'markers' must be a non-empty array of {time, comment, ...}."); }
        var added = addMarkers(comp, tg, args.markers);
        var res = markerResult(comp, tg, added, 20);
        res.note = res.markers.length < added.length ? "Showing the first " + res.markers.length + " markers; use list_markers for all." : undefined;
        return res;
    });

    AEMCP.register("list_markers", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var scope = String(args.scope || "all").toLowerCase(), limit = has(args, "limit") ? Number(args.limit) : 500;
        var out = { comp: comp.name, frameRate: r4(comp.frameRate) }, count = 0, i, j;
        if (has(args, "layer")) {
            var tg = markerProp(comp, args.layer);
            out.layer = tg.layer.name;
            out.layerMarkers = [];
            for (i = 1; i <= tg.prop.numKeys && count < limit; i++) { out.layerMarkers.push(markerJSON(tg.prop, i, comp)); count++; }
            out.total = tg.prop.numKeys;
            return out;
        }
        if (scope === "all" || scope === "comp") {
            var cp = markerProp(comp, null).prop;
            out.compMarkers = [];
            for (i = 1; i <= cp.numKeys && count < limit; i++) { out.compMarkers.push(markerJSON(cp, i, comp)); count++; }
        }
        if (scope === "all" || scope === "layers") {
            out.layers = [];
            for (j = 1; j <= comp.numLayers; j++) {
                var L = comp.layer(j), lp = L.property("ADBE Marker");
                if (!lp || lp.numKeys === 0) { continue; }
                var e = { index: j, name: L.name, markers: [] };
                for (i = 1; i <= lp.numKeys && count < limit; i++) { e.markers.push(markerJSON(lp, i, comp)); count++; }
                out.layers.push(e);
            }
        }
        if (count >= limit) { out.truncated = true; }
        return out;
    }, { undo: false });

    AEMCP.register("remove_markers", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var tg = markerProp(comp, args.layer), p = tg.prop;
        var all = !!args.all, idx = U.isArray(args.indices) ? args.indices : null;
        var t0 = null, t1 = null, match = has(args, "commentMatch") ? String(args.commentMatch).toLowerCase() : null;
        if (args.timeRange) {
            t0 = has(args.timeRange, "start") ? AEMCP.time(comp, args.timeRange.start) : -1e9;
            t1 = has(args.timeRange, "end") ? AEMCP.time(comp, args.timeRange.end) : 1e9;
        }
        if (!all && !idx && t0 === null && match === null) {
            AEMCP.fail("Say which markers to remove: all=true, indices=[...], timeRange={start,end} or commentMatch='text'.");
        }
        var removed = [];
        for (var i = p.numKeys; i >= 1; i--) {
            var ok = all;
            if (!all) {
                ok = true;
                if (idx && U.indexOf(idx, i) < 0) { ok = false; }
                var t = p.keyTime(i);
                if (ok && t0 !== null && (t < t0 - 1e-6 || t > t1 + 1e-6)) { ok = false; }
                if (ok && match !== null && String(p.keyValue(i).comment).toLowerCase().indexOf(match) < 0) { ok = false; }
            }
            if (ok) {
                removed.unshift({ time: r4(p.keyTime(i)), comment: p.keyValue(i).comment });
                p.removeKey(i);
            }
        }
        return { comp: comp.name, owner: tg.owner, layer: tg.layer ? tg.layer.name : undefined, removed: removed.length,
            removedMarkers: removed.slice(0, 100), remaining: p.numKeys };
    });

    /* ------------------------------------------------------------ audio */
    function levelsProp(L) {
        var g = L.property("ADBE Audio Group");
        return g ? g.property("ADBE Audio Levels") : null;
    }
    function audioLayer(comp, ref) {
        var L = AEMCP.getLayer(comp, ref);
        if (!(L instanceof AVLayer) || !L.hasAudio) { AEMCP.fail("Layer '" + L.name + "' has no audio."); }
        return L;
    }
    function db(v) {
        if (U.isArray(v)) { return [Number(v[0]), Number(v.length > 1 ? v[1] : v[0])]; }
        return [Number(v), Number(v)];
    }

    AEMCP.register("get_audio_info", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var refs = has(args, "layers") ? AEMCP.getLayers(comp, args.layers) : null, out = [], i, L;
        var pool = refs || [];
        if (!refs) { for (i = 1; i <= comp.numLayers; i++) { pool.push(comp.layer(i)); } }
        for (i = 0; i < pool.length; i++) {
            L = pool[i];
            if (!(L instanceof AVLayer) || !L.hasAudio) { continue; }
            var o = { index: L.index, name: L.name, type: AEMCP.layerType(L), audioEnabled: L.audioEnabled,
                inPoint: r4(L.inPoint), outPoint: r4(L.outPoint), startTime: r4(L.startTime), stretch: L.stretch };
            try { o.audioActive = L.audioActive; } catch (e0) {}
            try { o.solo = L.solo; } catch (e00) {}
            var lp = levelsProp(L);
            if (lp) {
                o.levelsDb = AEMCP.toJSONValue(lp.value);
                o.levelKeys = lp.numKeys;
                if (lp.numKeys && args.withKeys !== false) {
                    o.keys = [];
                    for (var k = 1; k <= lp.numKeys && k <= 50; k++) { o.keys.push({ time: r4(lp.keyTime(k)), db: AEMCP.toJSONValue(lp.keyValue(k)) }); }
                }
                if (lp.expressionEnabled && lp.expression) { o.expression = lp.expression; }
            }
            var s = L.source;
            if (s) {
                o.source = { id: s.id, name: s.name, duration: r4(s.duration), hasVideo: s.hasVideo };
                try { if (s.file) { o.source.file = s.file.fsName; } } catch (e1) {}
                try { if (s.mainSource && s.mainSource.conformFrameRate !== undefined) { o.source.conformFrameRate = s.mainSource.conformFrameRate; } } catch (e2) {}
            }
            try {
                var eff = L.property("ADBE Effect Parade");
                if (eff && eff.numProperties) {
                    o.effects = [];
                    for (var j = 1; j <= eff.numProperties; j++) { o.effects.push(eff.property(j).name); }
                }
            } catch (e3) {}
            out.push(o);
        }
        return { comp: comp.name, duration: r4(comp.duration), frameRate: r4(comp.frameRate), audioLayers: out.length, layers: out,
            note: "ExtendScript does not expose sample rate / bit depth; use audio_to_keyframes + detect_beats for amplitude analysis." };
    }, { undo: false });

    AEMCP.register("set_audio_levels", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var L = audioLayer(comp, args.layer);
        var lp = levelsProp(L);
        if (!lp) { AEMCP.fail("Layer '" + L.name + "' has no Audio Levels property."); }
        var silent = has(args, "silentDb") ? Number(args.silentDb) : -48;
        var done = [];
        if (args.clearKeys) { while (lp.numKeys) { lp.removeKey(lp.numKeys); } done.push("clearedKeys"); }
        var base = has(args, "level") ? db(args.level) : (lp.numKeys ? lp.valueAtTime(L.inPoint, true) : lp.value);
        if (has(args, "level") && !has(args, "time") && !args.keys && lp.numKeys === 0) { lp.setValue(base); done.push("level"); }
        else if (has(args, "level") && has(args, "time")) { lp.setValueAtTime(AEMCP.time(comp, args.time), base); done.push("levelKey"); }
        else if (has(args, "level") && lp.numKeys > 0 && !has(args, "fadeIn") && !has(args, "fadeOut")) {
            lp.setValueAtTime(comp.time, base); done.push("levelKeyAtCurrentTime");
        }
        if (U.isArray(args.keys)) {
            for (var i = 0; i < args.keys.length; i++) {
                var k = args.keys[i];
                lp.setValueAtTime(AEMCP.time(comp, k.time), db(k.level));
            }
            done.push(args.keys.length + " keys");
        }
        var fi = has(args, "fadeIn") ? Number(args.fadeIn) : 0, fo = has(args, "fadeOut") ? Number(args.fadeOut) : 0;
        var inT = L.inPoint, outT = L.outPoint;
        if (fi > 0 || fo > 0) {
            if (fi + fo > outT - inT + 1e-6) { AEMCP.fail("fadeIn + fadeOut (" + (fi + fo) + " s) is longer than the layer (" + r4(outT - inT) + " s)."); }
        }
        if (fi > 0) {
            lp.setValueAtTime(inT, [silent, silent]);
            lp.setValueAtTime(inT + fi, base);
            done.push("fadeIn " + fi + "s");
        }
        if (fo > 0) {
            lp.setValueAtTime(outT - fo, base);
            lp.setValueAtTime(outT, [silent, silent]);
            done.push("fadeOut " + fo + "s");
        }
        if (has(args, "audioEnabled")) { L.audioEnabled = !!args.audioEnabled; done.push("audioEnabled"); }
        var keys = [];
        for (var j = 1; j <= lp.numKeys && j <= 50; j++) { keys.push({ time: r4(lp.keyTime(j)), db: AEMCP.toJSONValue(lp.keyValue(j)) }); }
        return { comp: comp.name, layer: L.name, applied: done, levelsDb: AEMCP.toJSONValue(lp.value), numKeys: lp.numKeys, keys: keys };
    });

    function findAmplitudeLayer(comp, ref) {
        if (ref !== undefined && ref !== null && ref !== "") { return AEMCP.getLayer(comp, ref); }
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.name.indexOf("Audio Amplitude") === 0) { return L; }
            try { if (L.property("ADBE Effect Parade").property("Both Channels")) { return L; } } catch (e) {}
        }
        return null;
    }
    function sliderPaths(L) {
        var out = {}, fx = L.property("ADBE Effect Parade");
        for (var i = 1; i <= fx.numProperties; i++) {
            var e = fx.property(i);
            if (e.matchName === "ADBE Slider Control") { out[e.name] = "Effects/" + e.name + "/Slider"; }
        }
        return out;
    }

    function convertAudio(comp, L, args) {
        if (!(L instanceof AVLayer) || !L.hasAudio) { AEMCP.fail("Layer '" + L.name + "' has no audio, so there is nothing to convert."); }
        if (!L.audioEnabled) { AEMCP.fail("Audio of layer '" + L.name + "' is switched off; enable it first (set_audio_levels audioEnabled=true)."); }
        var id = 0;
        try { id = app.findMenuCommandId("Convert Audio to Keyframes"); } catch (e0) { id = 0; }
        if (!id) { AEMCP.fail("Menu command 'Convert Audio to Keyframes' not found (non-English AE?)."); }
        var savedWA = null;
        if (args.fullLayer !== false) {
            savedWA = [comp.workAreaStart, comp.workAreaDuration];
            var ws = Math.max(0, L.inPoint), we = Math.min(comp.duration, L.outPoint);
            if (we - ws >= 1 / comp.frameRate) { comp.workAreaStart = ws; comp.workAreaDuration = we - ws; }
        }
        comp.openInViewer();
        for (var i = 1; i <= comp.numLayers; i++) { comp.layer(i).selected = false; }
        L.selected = true;
        var before = {};
        for (i = 1; i <= comp.numLayers; i++) { before[comp.layer(i).id] = true; }
        app.executeCommand(id);
        if (savedWA) { try { comp.workAreaStart = savedWA[0]; comp.workAreaDuration = savedWA[1]; } catch (eW) {} }
        var amp = null;
        for (i = 1; i <= comp.numLayers; i++) { if (!before[comp.layer(i).id]) { amp = comp.layer(i); break; } }
        if (!amp) { AEMCP.fail("Convert Audio to Keyframes did not create a layer (is the comp open in the viewer and the layer audible within the work area?)."); }
        if (args.name) { amp.name = String(args.name); }
        return amp;
    }

    AEMCP.register("audio_to_keyframes", function (args) {
        var comp = AEMCP.getComp(args.comp);
        if (!has(args, "layer")) { AEMCP.fail("'layer' (the audio layer) is required."); }
        var L = AEMCP.getLayer(comp, args.layer);
        var amp = convertAudio(comp, L, args);
        var both = null;
        try { both = amp.property("ADBE Effect Parade").property("Both Channels").property(1); } catch (e) {}
        return { comp: comp.name, sourceLayer: L.name, amplitudeLayer: brief(amp), sliders: sliderPaths(amp),
            numKeys: both ? both.numKeys : null,
            expressionExample: "thisComp.layer(\"" + amp.name + "\").effect(\"Both Channels\")(\"Slider\")" };
    });

    AEMCP.register("detect_beats", function (args) {
        var comp = AEMCP.getComp(args.comp);
        var amp = findAmplitudeLayer(comp, args.amplitudeLayer), created = false;
        if (!amp) {
            if (!has(args, "audioLayer")) { AEMCP.fail("No 'Audio Amplitude' layer in '" + comp.name + "'. Pass audioLayer to create one, or run audio_to_keyframes first."); }
            amp = convertAudio(comp, AEMCP.getLayer(comp, args.audioLayer), {});
            created = true;
        }
        var chName = { both: "Both Channels", left: "Left Channel", right: "Right Channel" }[String(args.channel || "both").toLowerCase()];
        if (!chName) { AEMCP.fail("Bad channel '" + args.channel + "'. Valid: both, left, right."); }
        var fx = null;
        try { fx = amp.property("ADBE Effect Parade").property(chName); } catch (e0) {}
        if (!fx) { AEMCP.fail("Layer '" + amp.name + "' has no '" + chName + "' slider. Is it an Audio Amplitude layer?"); }
        var s = fx.property(1), fps = comp.frameRate, fd = 1 / fps;
        var t0 = has(args, "startTime") ? AEMCP.time(comp, args.startTime) : 0;
        var t1 = has(args, "endTime") ? AEMCP.time(comp, args.endTime) : comp.duration;
        var times = [], vals = [], i, t;
        if (s.numKeys > 1 && !s.expressionEnabled) {
            for (i = 1; i <= s.numKeys; i++) {
                t = s.keyTime(i);
                if (t < t0 - 1e-6 || t > t1 + 1e-6) { continue; }
                times.push(t); vals.push(s.keyValue(i));
            }
        } else {
            for (t = t0; t < t1 - 1e-9; t += fd) { times.push(t); vals.push(s.valueAtTime(t, false)); }
        }
        if (vals.length < 3) { AEMCP.fail("Not enough samples in the range to detect beats."); }
        var max = 0, sum = 0;
        for (i = 0; i < vals.length; i++) { if (vals[i] > max) { max = vals[i]; } sum += vals[i]; }
        var thr = has(args, "absoluteThreshold") ? Number(args.absoluteThreshold) : max * (has(args, "threshold") ? Number(args.threshold) : 0.5);
        var gap = has(args, "minGap") ? Number(args.minGap) : 0.25;
        var beats = [];
        for (i = 1; i < vals.length - 1; i++) {
            var v = vals[i];
            if (v < thr || v < vals[i - 1] || v <= vals[i + 1]) { continue; }
            var last = beats.length ? beats[beats.length - 1] : null;
            if (last && times[i] - last.time < gap) {
                if (v > last.value) { last.time = times[i]; last.value = v; }
                continue;
            }
            beats.push({ time: times[i], value: v });
        }
        var outTimes = [], detail = [];
        for (i = 0; i < beats.length; i++) {
            outTimes.push(r4(beats[i].time));
            detail.push({ time: r4(beats[i].time), frame: Math.round(beats[i].time * fps), value: r4(beats[i].value) });
        }
        var markers = 0;
        if (args.addMarkers && beats.length) {
            var tg = args.markerLayer !== undefined ? markerProp(comp, args.markerLayer) : markerProp(comp, null);
            var label = has(args, "markerLabel") ? Number(args.markerLabel) : null;
            for (i = 0; i < beats.length; i++) {
                var m = { comment: (args.markerComment !== undefined ? String(args.markerComment) : "beat") + (args.numberMarkers === false ? "" : " " + (i + 1)) };
                if (label !== null) { m.label = label; }
                tg.prop.setValueAtTime(beats[i].time, buildMarker(m));
                markers++;
            }
        }
        var limit = has(args, "limit") ? Number(args.limit) : 500;
        var res = { comp: comp.name, amplitudeLayer: amp.name, createdAmplitudeLayer: created, channel: chName,
            samples: vals.length, max: r4(max), mean: r4(sum / vals.length), threshold: r4(thr), minGap: gap,
            count: beats.length, beatTimes: outTimes.slice(0, limit), markersAdded: markers };
        if (args.detail) { res.beats = detail.slice(0, limit); }
        if (beats.length > 1) {
            var span = beats[beats.length - 1].time - beats[0].time;
            if (span > 0) { res.averageBpm = r4(60 * (beats.length - 1) / span); }
        }
        if (outTimes.length > limit) { res.truncated = true; }
        return res;
    });

    /* ------------------------------------------------------------ time */
    function pad(n, w) { var s = String(Math.abs(n)); while (s.length < w) { s = "0" + s; } return (n < 0 ? "-" : "") + s; }
    function timecode(sec, fps, drop) {
        var base = Math.round(fps), neg = sec < 0;
        var fr = Math.round(Math.abs(sec) * fps);
        if (drop && (base === 30 || base === 60)) {
            var d = base === 30 ? 2 : 4, perMin = base * 60 - d, per10 = perMin * 10 + d;
            var tens = Math.floor(fr / per10), rem = fr % per10;
            fr += 9 * d * tens + (rem > d ? d * Math.floor((rem - d) / perMin) : 0);
        }
        var ff = fr % base, ts = Math.floor(fr / base);
        var tc = pad(Math.floor(ts / 3600), 2) + ":" + pad(Math.floor(ts / 60) % 60, 2) + ":" + pad(ts % 60, 2) + (drop ? ";" : ":") + pad(ff, 2);
        return (neg ? "-" : "") + tc;
    }
    function parseTimecode(s, fps) {
        var drop = s.indexOf(";") >= 0, p = s.replace(/^-/, "").split(/[:;]/), base = Math.round(fps);
        while (p.length < 4) { p.unshift("0"); }
        var h = Number(p[0]), m = Number(p[1]), sec = Number(p[2]), f = Number(p[3]);
        var frames = ((h * 3600) + m * 60 + sec) * base + f;
        if (drop && (base === 30 || base === 60)) {
            var d = base === 30 ? 2 : 4, totalMin = h * 60 + m;
            frames -= d * (totalMin - Math.floor(totalMin / 10));
        }
        return (s.charAt(0) === "-" ? -1 : 1) * frames / fps;
    }

    AEMCP.register("time_convert", function (args) {
        var comp = null;
        if (has(args, "comp") || !has(args, "fps")) { comp = AEMCP.getComp(args.comp); }
        var fps = has(args, "fps") ? Number(args.fps) : comp.frameRate;
        if (!(fps > 0)) { AEMCP.fail("Frame rate must be > 0."); }
        var ds = comp ? comp.displayStartTime : 0, drop = false;
        try { if (comp && comp.dropFrame) { drop = true; } } catch (e) {}
        if (has(args, "dropFrame")) { drop = !!args.dropFrame; }
        var from = String(args.from || "auto").toLowerCase();
        var vals = U.isArray(args.values) ? args.values : [args.value];
        if (vals.length === 1 && (vals[0] === undefined || vals[0] === null)) { AEMCP.fail("Pass 'value' (or 'values')."); }
        var out = [];
        for (var i = 0; i < vals.length; i++) {
            var v = vals[i], sec, s = String(v);
            if (from === "seconds") { sec = Number(v); }
            else if (from === "frames") { sec = Number(String(v).replace(/f$/, "")) / fps; }
            else if (from === "timecode" || from === "display_timecode") {
                sec = parseTimecode(s, fps);
                if (from === "display_timecode") { sec -= ds; }
            } else if (typeof v === "number") { sec = v; }
            else if (/^-?[\d:;]+$/.test(s) && /[:;]/.test(s)) { sec = parseTimecode(s, fps); }
            else { sec = AEMCP.time({ frameRate: fps, time: 0 }, v); }
            if (isNaN(sec)) { AEMCP.fail("Cannot parse time value '" + v + "'."); }
            var o = { input: v, seconds: r4(sec), frames: Math.round(sec * fps), exactFrames: r4(sec * fps),
                timecode: timecode(sec, fps, drop) };
            if (ds) { o.displaySeconds = r4(sec + ds); o.displayFrames = Math.round((sec + ds) * fps); o.displayTimecode = timecode(sec + ds, fps, drop); }
            try { o.currentFormat = timeToCurrentFormat(sec + ds, fps); } catch (e2) {}
            out.push(o);
        }
        var res = { fps: r4(fps), dropFrame: drop, displayStartTime: r4(ds) };
        if (comp) { res.comp = comp.name; res.duration = r4(comp.duration); res.totalFrames = Math.round(comp.duration * fps); }
        if (U.isArray(args.values)) { res.results = out; } else { U.extend(res, out[0]); }
        return res;
    }, { undo: false });
}());
