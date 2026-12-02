export default [
  { tool: "bridge_status", expect: (r) => r.afterEffectsRunning === true || "AE not running" },
  { tool: "get_app_info", expect: (r) => (typeof r.version === "string" && r.project !== undefined) || "no version" },
  { tool: "run_script", args: { code: "1 + 2" }, expect: (r) => r === 3 || `got ${r}` },
  { tool: "run_script", name: "function body", args: { code: "return args.a * 2;", wrapInFunction: true, args: { a: 21 } }, expect: (r) => r === 42 || `got ${r}` },
  { tool: "run_script", name: "error surfaces", args: { code: "throw new Error('boom')" }, expectError: true },
  { tool: "batch", args: { commands: [{ command: "ping" }, { command: "get_app_info" }] }, expect: (r) => r.failed === 0 || JSON.stringify(r) },
];
