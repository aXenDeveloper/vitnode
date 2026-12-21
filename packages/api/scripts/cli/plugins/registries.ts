import { existsSync } from "node:fs";
import { join } from "node:path";

import { ConfigError, errorMessage } from "../errors";
import { loadFrontendIntegration } from "../frontend";

/**
 * Writes an app's `src/*.gen.ts` registries with `@vitnode/core`'s generator,
 * before anything loads `src/vitnode.api.config.ts`: that config imports
 * `content-modules.gen.ts` and `plugin-inventory.gen.ts`, which are gitignored
 * and otherwise written only once Vite starts - after the database bootstrap.
 *
 * Does nothing outside an app (no `src/vitnode.config.ts` or no core).
 */
export const generateAppRegistries = async (root: string): Promise<void> => {
  if (!existsSync(join(root, "src", "vitnode.config.ts"))) return;
  const frontend = await loadFrontendIntegration(root);
  if (frontend?.generateRegistries === undefined) return;

  try {
    await frontend.generateRegistries(root);
  } catch (error) {
    throw new ConfigError(errorMessage(error), { cause: error });
  }
};
