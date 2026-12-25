import { copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Files the scaffolder's templates take from `apps/api`, as [from, to]. */
const API_TEMPLATE_FILES = [
  // `apps/api` runs on Bun. The Node template has its own `tsconfig.json`.
  ["tsconfig.json", "api-bun/tsconfig.json"],
  ["drizzle.config.ts", "api/drizzle.config.ts"],
  // npm drops a file named `.gitignore` from a package.
  [".gitignore", "api/.gitignore_template"],
];

const apiTemplates = (workspace: string) =>
  API_TEMPLATE_FILES.map(([from, to]) => ({
    from: join(workspace, "apps/api", from),
    name: to,
    to: join(workspace, "packages/create-vitnode-app/copy-of-vitnode-app", to),
  }));

export const copyApiTemplate = (workspace: string): void => {
  for (const { from, to } of apiTemplates(workspace)) copyFileSync(from, to);
};

/** Templates the next version bump would change. */
export const outdatedApiTemplates = (workspace: string): string[] =>
  apiTemplates(workspace)
    .filter(({ from, to }) => !readFileSync(from).equals(readFileSync(to)))
    .map(({ name }) => name);
