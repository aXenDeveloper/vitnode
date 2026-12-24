import { copyFileSync } from "node:fs";
import { join } from "node:path";

/** Files the scaffolder's templates take from `apps/api`, as [from, to]. */
const API_TEMPLATE_FILES = [
  // `apps/api` runs on Bun. The Node template has its own `tsconfig.json`.
  ["tsconfig.json", "api-bun/tsconfig.json"],
  ["drizzle.config.ts", "api/drizzle.config.ts"],
  // npm drops a file named `.gitignore` from a package.
  [".gitignore", "api/.gitignore_template"],
];

export const copyApiTemplate = (workspace: string): void => {
  const templates = join(
    workspace,
    "packages/create-vitnode-app/copy-of-vitnode-app",
  );
  for (const [from, to] of API_TEMPLATE_FILES) {
    copyFileSync(join(workspace, "apps/api", from), join(templates, to));
  }
};
