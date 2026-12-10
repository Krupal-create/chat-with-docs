// Asking questions in the terminal, for the setup programs.
import fs from "node:fs";
import readline from "node:readline";
import { setEnvValues } from "./setup-lib.mjs";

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

export async function askUntilGood(question, check, options) {
  for (;;) {
    const result = await check(await ask(question, options));
    if (result.value) {
      console.log("   OK\n");
      return result.value;
    }
    console.log(`   Not yet: ${result.problem}\n`);
  }
}

/** Saves values into a .env file, starting from its template if it's new. */
export function save(file, template, values) {
  const raw = fs.readFileSync(fs.existsSync(file) ? file : template);
  // Some Windows editors save as UTF-16, which Node can't read as a .env file.
  const text = raw.toString(raw[0] === 0xff ? "utf16le" : "utf8");
  fs.writeFileSync(file, setEnvValues(text, values));
}
