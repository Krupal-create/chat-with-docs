// Pre-commit check: stops a commit that contains an API key or a .env file.
import { execFileSync } from "node:child_process";

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const SECRET_PATTERNS = [
  ["Groq API key", /gsk_[A-Za-z0-9]{20,}/],
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{20,}/],
  ["JWT (old-style Supabase key)", /eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/],
  ["database password", /postgres(ql)?:\/\/[^\s:@\/]+:[^\s@]{6,}@/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

const stagedFiles = git(
  "diff",
  "--cached",
  "--name-only",
  "--diff-filter=ACMR",
  "-z",
)
  .split("\0")
  .filter(Boolean);

const problems = [];

for (const file of stagedFiles) {
  const name = file.split("/").pop();
  if (/^\.env(\.|$)/.test(name) && name !== ".env.example") {
    problems.push(`${file}: .env files must not be committed`);
    continue;
  }
  const content = git("show", `:${file}`);
  for (const [label, pattern] of SECRET_PATTERNS) {
    // Report the kind of secret only. Never print the secret itself.
    if (pattern.test(content)) problems.push(`${file}: looks like a ${label}`);
  }
}

if (problems.length > 0) {
  console.error("Commit stopped, possible secrets found:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
