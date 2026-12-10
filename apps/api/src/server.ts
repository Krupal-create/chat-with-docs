import { createApp } from "./app.js";
import { loadConfig, missingKeys } from "./config.js";

const config = loadConfig();

const server = createApp(config).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`API running on http://localhost:${config.PORT}`);
  const missing = missingKeys(config);
  if (missing.length > 0) {
    console.warn(`Not set yet in apps/api/.env: ${missing.join(", ")}`);
  }
});

process.on("SIGTERM", () => server.close());
