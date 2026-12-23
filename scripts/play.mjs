// Runs the game on this computer and tells you what to type into other devices.
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const port = process.env.PORT ?? "8787";
const lan = Object.entries(networkInterfaces())
  .filter(([name]) => /^(en|eth|wl)/i.test(name) || process.platform === "win32")
  .flatMap(([, list]) => list).find(a => a.family === "IPv4" && !a.internal)?.address;

console.log(`\n  IT WAS THE DOG\n  This computer:  http://localhost:${port}`);
if (lan) console.log(`  Same wifi:      http://${lan}:${port}`);
console.log("  Ctrl+C to stop\n");

const args = ["dev", "--ip", "0.0.0.0", "--port", port, "--show-interactive-dev-session=false"];
if (lan) args.push("--var", `LAN_URL:http://${lan}:${port}`);
const run = (cmd, a) => spawn(cmd, a, { stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
const child = run("wrangler", args);
child.on("error", () => run("npx", ["--yes", "wrangler@4", ...args]).on("exit", c => process.exit(c ?? 0)));
child.on("exit", c => process.exit(c ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill(s));
