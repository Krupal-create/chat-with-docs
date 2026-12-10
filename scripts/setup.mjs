// `npm run setup`: asks for the Supabase values one at a time, tests each one,
// then writes apps/api/.env and apps/web/.env.local.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import {
  findKey,
  findProjectUrl,
  setEnvValues,
  testPublishableKey,
  testSecretKey,
} from "./setup-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const API_ENV = path.join(root, "apps/api/.env");
const WEB_ENV = path.join(root, "apps/web/.env.local");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

// Show * instead of the secret key while it is being pasted.
let hidden = false;
const writeNormally = rl._writeToOutput?.bind(rl);
if (writeNormally && process.stdout.isTTY) {
  rl._writeToOutput = (text) => {
    if (!hidden) return writeNormally(text);
    writeNormally(/[\r\n]/.test(text) ? "\n" : "*");
  };
}

rl.on("close", () => {
  console.log("\nSetup stopped. Nothing was saved. Run it again any time.");
  process.exit(1);
});

function ask(question, { hide = false } = {}) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      hidden = false;
      resolve(answer);
    });
    hidden = hide;
  });
}

async function askUntilGood(question, check, options) {
  for (;;) {
    const result = await check(await ask(question, options));
    if (result.value) {
      console.log("   OK\n");
      return result.value;
    }
    console.log(`   Not yet: ${result.problem}\n`);
  }
}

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

function save(file, template, values) {
  const source = fs.existsSync(file) ? file : path.join(root, template);
  const raw = fs.readFileSync(source);
  // Some Windows editors save as UTF-16, which Node can't read as a .env file.
  const text = raw.toString(raw[0] === 0xff ? "utf16le" : "utf8");
  fs.writeFileSync(file, setEnvValues(text, values));
}

save(API_ENV, "apps/api/.env.example", {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: publishableKey,
  SUPABASE_SECRET_KEY: secretKey,
});
save(WEB_ENV, "apps/web/.env.example", {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
});

console.log(`==============================================
  CONNECTED. Both files are saved for you.
==============================================
Start the app with:  npm run dev
`);
process.exit(0);
