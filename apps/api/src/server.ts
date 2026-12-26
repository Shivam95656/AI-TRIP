import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { store } from "./repositories/store.ts";
import { logger } from "./lib/errors.ts";
await store.init();
const server = createApp().listen(config.PORT, "0.0.0.0", () =>
  logger.info(
    {
      port: config.PORT,
      mode: config.DEMO_MODE === "true" ? "demo" : "production",
    },
    "TripAI API ready",
  ),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    server.close(() => {
      void store.persist().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
