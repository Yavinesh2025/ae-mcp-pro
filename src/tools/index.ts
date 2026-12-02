import type { ToolDef } from "../registry.js";
import { tools as system } from "./system.js";
import { tools as project } from "./project.js";
import { tools as comp } from "./comp.js";
import { tools as layers } from "./layers.js";
import { tools as animation } from "./animation.js";
import { tools as effects } from "./effects.js";
import { tools as text } from "./text.js";
import { tools as shapes } from "./shapes.js";
import { tools as render } from "./render.js";
import { tools as scene } from "./scene.js";
import { tools as workflow } from "./workflow.js";

/** Every tool, grouped by module (order = listing order). */
export const modules: Record<string, ToolDef[]> = { system, project, comp, layers, animation, effects, text, shapes, render, scene, workflow };

export const allTools: ToolDef[] = Object.values(modules).flat();
