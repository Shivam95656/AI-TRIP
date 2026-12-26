import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const directory = await mkdtemp(join(tmpdir(), "tripai-smoke-"));
const child = spawn(process.execPath, ["apps/api/dist/server.js"], {
  env: {
    ...process.env,
    NODE_ENV: "test",
    DEMO_MODE: "true",
    PORT: "4101",
    DEMO_STORAGE_PATH: join(directory, "demo.json"),
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});
let logs = "";
child.stdout.on("data", (data) => (logs += data));
child.stderr.on("data", (data) => (logs += data));
try {
  let response;
  for (let i = 0; i < 50; i++) {
    try {
      response = await fetch("http://127.0.0.1:4101/api/v1/health");
      if (response.ok) break;
    } catch {
      /* Retry while the compiled server starts. */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(response?.ok, logs);
  assert.equal((await response.json()).data.mode, "demo");
  const schema = await fetch("http://127.0.0.1:4101/api/v1/openapi.json");
  assert.equal((await schema.json()).openapi, "3.1.0");
  console.log(
    "PASS compiled API starts and serves health/OpenAPI without source workspace imports",
  );
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill();
    await exited;
  }
  await rm(join(directory, "demo.json"), { force: true });
  await rmdir(directory).catch(() => {});
}
