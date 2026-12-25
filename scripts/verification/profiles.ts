/** One supported way to install VitNode. PR 04 adds the rest of the matrix. */
export interface Profile {
  /** The app's folder in the generated project, which also owns the schema. */
  appDirectory: string;
  /** Passed to the packed `create-vitnode-app`, after the project's name. */
  scaffoldArgs: readonly string[];
  /** Generated files the profile promises, relative to the project. */
  files: readonly string[];
  /** What would mean the scaffold picked another shape. */
  absent: readonly string[];
  /** VitNode packages the install may contain - these and no others. */
  packages: readonly string[];
  summary: string;
}

const PROFILES = {
  "bun-core": {
    absent: [
      ".git",
      "apps/api",
      "node_modules",
      "package-lock.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "wrangler.jsonc",
    ],
    appDirectory: "apps/web",
    files: [
      "Dockerfile",
      "docker-compose.prod.yml",
      "docker-compose.yml",
      "package.json",
      "turbo.json",
      "apps/web/.env.example",
      "apps/web/drizzle.config.ts",
      "apps/web/oxlint.config.ts",
      "apps/web/package.json",
      "apps/web/src/routes/api/$.ts",
      "apps/web/src/vitnode.api.config.ts",
      "apps/web/src/vitnode.config.ts",
      "apps/web/vite.config.ts",
    ],
    packages: ["@vitnode/api", "@vitnode/config", "@vitnode/core"],
    // Every question has to be answered here: the scaffold asks about a flag
    // that is left out, and nobody is there to answer.
    scaffoldArgs: [
      ...["--mode", "singleApp"],
      ...["--deploy", "bun"],
      ...["--package-manager", "bun"],
      "--monorepo",
      "--docker",
      "--oxlint",
      "--no-plugins",
      "--skip-git",
      "--skip-install",
    ],
    summary: "Bun, Single App with Turborepo, Docker files, no plugins",
  },
} as const satisfies Record<string, Profile>;

export type ProfileName = keyof typeof PROFILES;

export const PROFILE_NAMES = Object.keys(PROFILES) as ProfileName[];

export const isProfileName = (name: string): name is ProfileName =>
  Object.hasOwn(PROFILES, name);

export const profileOf = (name: ProfileName): Profile => PROFILES[name];
