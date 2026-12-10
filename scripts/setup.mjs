// `npm run setup`: asks for the Supabase values one at a time, tests each one,
// then writes apps/api/.env and apps/web/.env.local.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { askUntilGood, save } from "./prompt.mjs";
import {
  findKey,
  findProjectUrl,
  testPublishableKey,
  testSecretKey,
} from "./setup-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_ENV = path.join(root, "apps/api/.env");
const WEB_ENV = path.join(root, "apps/web/.env.local");

console.log(`
==============================================
  Connect this project to Supabase (3 values)
==============================================
Right-click to paste. Press Enter after each one.
`);

const url = await askUntilGood("1 of 3. Paste the PROJECT URL: ", (text) =>
  findProjectUrl(text),
);

const publishableKey = await askUntilGood(
  "2 of 3. Paste the PUBLISHABLE key: ",
  async (text) => {
    const found = findKey(text, "publishable");
    return found.value ? testPublishableKey(url, found.value) : found;
  },
);

const secretKey = await askUntilGood(
  "3 of 3. Paste the SECRET key (shown as *): ",
  async (text) => {
    const found = findKey(text, "secret");
    return found.value ? testSecretKey(url, found.value) : found;
  },
  { hide: true },
);

save(API_ENV, path.join(root, "apps/api/.env.example"), {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
  SUPABASE_SECRET_KEY: secretKey,
});
save(WEB_ENV, path.join(root, "apps/web/.env.example"), {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
});

console.log(`==============================================
  CONNECTED. Both files are saved for you.
==============================================
Start the app with:  npm run dev
`);
process.exit(0);
