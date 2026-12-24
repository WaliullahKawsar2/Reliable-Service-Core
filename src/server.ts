import { buildApp } from "./app.js";
import { config } from "./config/env.js";
const settings = config();
const app = await buildApp({ ...settings, logger: true });
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await app.close();
  });
await app.listen({ port: settings.port, host: "0.0.0.0" });
