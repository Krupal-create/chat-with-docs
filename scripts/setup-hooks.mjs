// Runs after `npm install`. Turns on the pre-commit secret check.
// Does nothing when there is no git repo (for example on a deploy server).
import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], {
    stdio: "ignore",
  });
} catch {
  // Not a git checkout: nothing to set up.
}
