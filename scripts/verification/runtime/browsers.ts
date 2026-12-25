import { homedir } from "node:os";
import { join } from "node:path";

/** Playwright looks below `HOME`, which a run replaces with an empty one. */
export const browsersPath = (): string =>
  process.env.PLAYWRIGHT_BROWSERS_PATH ??
  join(
    homedir(),
    process.platform === "darwin" ? "Library/Caches" : ".cache",
    "ms-playwright",
  );
