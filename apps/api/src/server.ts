import { createApp } from "./app.js";
import { loadConfig, missingKeys } from "./config.js";
import { embed } from "./documents/embed.js";
import { runExtract } from "./documents/run-extract.js";
import { createStore } from "./documents/store.js";
import { startWorker } from "./documents/worker.js";
import { createBackend } from "./supabase.js";

const config = loadConfig();

const store = createStore(config);
const worker = store
  ? startWorker(store, { extract: runExtract, embed })
  : null;

const app = createApp(config, createBackend(config), store, () =>
  worker?.wake(),
);
const server = app.listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`API running on http://localhost:${config.PORT}`);
  const missing = missingKeys(config);
  if (missing.length > 0) {
    console.warn(`Not set yet in apps/api/.env: ${missing.join(", ")}`);
  }
});

let stopping = false;
async function shutDown() {
  if (stopping) return;
  stopping = true;
  server.close();
  await worker?.stop();
  process.exit(0);
}
process.on("SIGTERM", shutDown);
process.on("SIGINT", shutDown);
