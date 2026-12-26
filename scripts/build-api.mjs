import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
await build({
  entryPoints: [
    `${root}apps/api/src/server.ts`,
    `${root}apps/api/src/worker.ts`,
  ],
  outdir: `${root}apps/api/dist`,
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  alias: {
    "@tripai/shared": `${root}packages/shared/src/index.ts`,
    "@tripai/validation": `${root}packages/validation/src/index.ts`,
  },
  logLevel: "info",
});
