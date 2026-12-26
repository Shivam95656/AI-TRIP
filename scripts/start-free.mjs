// A single free web instance: all processes stop when the host sleeps.
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const origin = process.env.RENDER_EXTERNAL_URL || process.env.WEB_ORIGIN;
if (!origin?.startsWith("https://"))
  throw new Error("An HTTPS web origin is required");
const env = {
  ...process.env,
  NODE_ENV: "production",
  DEMO_MODE: "false",
  WEB_ORIGIN: origin,
  WEB_STATIC_DIR: resolve("apps/web/dist"),
};
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  const timer = setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
  }, 8000);
  timer.unref();
}
for (const entry of ["server", "worker"]) {
  const child = spawn(process.execPath, [`apps/api/dist/${entry}.js`], {
    env,
    stdio: "inherit",
  });
  children.push(child);
  child.on("error", () => {
    console.error(`${entry} could not start`);
    stop(1);
  });
  child.on("exit", () => {
    if (!stopping) stop(1);
  });
}
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(0));
