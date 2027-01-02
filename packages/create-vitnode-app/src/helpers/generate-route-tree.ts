import { runNode } from "./run-node.js";

/**
 * Writes `src/routeTree.gen.ts` with the generator TanStack Start brings. Only
 * the app depends on Start, so the generator is looked up through it: a strict
 * `node_modules` (pnpm) has no other way to it. The footer is the one Start's
 * Vite plugin adds, which types the router for the whole app.
 */
const GENERATE_ROUTE_TREE = `
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const root = process.cwd();
let from = join(root, "package.json");
for (const name of ["@tanstack/react-start", "@tanstack/start-plugin-core"])
  from = createRequire(from).resolve(name + "/package.json");
const entry = createRequire(from).resolve("@tanstack/router-generator");
const { Generator, getConfig } = (await import(pathToFileURL(entry).href)).default;
const config = getConfig(
  {
    generatedRouteTree: join(root, "src/routeTree.gen.ts"),
    routesDirectory: join(root, "src/routes"),
    routeTreeFileFooter: [
      "import type { getRouter } from './router.tsx'",
      "import type { startInstance } from './start.ts'",
      "declare module '@tanstack/react-start' {",
      "  interface Register {",
      "    ssr: true",
      "    router: Awaited<ReturnType<typeof getRouter>>",
      "    config: Awaited<ReturnType<typeof startInstance.getOptions>>",
      "  }",
      "}",
    ],
    target: "react",
  },
  root,
);
await new Generator({ config, root }).run();
process.exit(0);
`;

/**
 * Generates the route tree `src/router.tsx` imports, so a new app type-checks
 * before its first `dev` or `build`, which write the same file again.
 */
export const generateRouteTree = async (webDir: string) =>
  await runNode(["--input-type=module", "--eval", GENERATE_ROUTE_TREE], webDir);
