// `npm run setup:chat`: asks for a Groq key, tests it, and saves it.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { askUntilGood, save } from "./prompt.mjs";
import { findGroqKey, testGroqKey } from "./setup-lib.mjs";

const api = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../apps/api",
);

console.log(`
==============================================
  Connect the chat to Groq (1 value)
==============================================
Right-click to paste, then press Enter.
`);

const key = await askUntilGood(
  "Paste the GROQ key (shown as *): ",
  async (text) => {
    const found = findGroqKey(text);
    return found.value ? testGroqKey(found.value) : found;
  },
  { hide: true },
);
save(path.join(api, ".env"), path.join(api, ".env.example"), {
  GROQ_API_KEY: key,
});

console.log(`CONNECTED. The key is saved.
Stop the app if it is running, then start it with:  npm run dev
`);
process.exit(0);
