import type { BlockRegistry } from "@/blocks";

import { createBlockRegistry, getDefaultBlockRegistry } from "@/blocks";
import { blocks as coreBlocks } from "@/blocks/built-in";

let coreOnly: BlockRegistry | undefined;

/**
 * The registry a page's widget areas render and offer blocks from: the process
 * default the app's generated `blocks.gen.ts` installs, or core's own blocks in
 * an app that never evaluates that file.
 */
export const pageWidgetsRegistry = (): BlockRegistry => {
  const installed = getDefaultBlockRegistry();

  if (installed) return installed;

  coreOnly ??= createBlockRegistry([coreBlocks]);

  return coreOnly;
};
