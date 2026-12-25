import type { PackageManager } from "./packages/package-manager.ts";
import type { PromptAnswer } from "./runtime/processes.ts";

/** One supported way to install VitNode. */
export interface Profile {
  /** Questions the arguments cannot answer, in the order they are asked. */
  answers?: readonly PromptAnswer[];
  /** The folder, in the generated project, of the app that owns the schema. */
  appDirectory: string;
  /** Nothing is on the command line: the CLI asks, installs and commits. */
  interactive?: boolean;
  /** Passed to the packed `create-vitnode-app`, after the project's name. */
  scaffoldArgs: readonly string[];
  /** Generated files the profile promises, relative to the project. */
  files: readonly string[];
  /** What would mean the scaffold picked another shape. */
  absent: readonly string[];
  /** VitNode packages the install may contain - these and no others. */
  packages: readonly string[];
  packageManager: PackageManager;
  /** Files the scaffold is known to leave out, although its README names them. */
  reportedFiles?: readonly string[];
  /** The server has no WebSocket, although the guide says every app does. */
  reportedNoSocket?: boolean;
  /**
   * Ranges the scaffold is known to get wrong, as `<package.json>
   * <field>.<name>`. Reported by every run until they are right.
   */
  reportedRanges?: readonly string[];
  /** What the production build runs on. */
  runtime: "bun" | "node" | "worker";
  summary: string;
  /** The site of a split deployment, which has no API of its own. */
  webDirectory?: string;
}

/** Files that belong to one choice only, so another choice must not have them. */
const LOCKFILES = ["bun.lock", "package-lock.json", "pnpm-lock.yaml"];
const NOT_YET = [".git", "node_modules", ...LOCKFILES];
const PRODUCTION_DOCKER = [
  ".dockerignore",
  "Dockerfile",
  "docker-compose.prod.yml",
];
const DOCKER_FILES = [...PRODUCTION_DOCKER, "docker-compose.yml"];
const API_FILES = [
  ".env.example",
  "drizzle.config.ts",
  "package.json",
  "src/vitnode.api.config.ts",
];
const SITE_FILES = ["package.json", "src/vitnode.config.ts", "vite.config.ts"];
/** One app that is both the site and, at `/api`, its API. */
const SINGLE_APP_FILES = [...API_FILES, ...SITE_FILES, "src/routes/api/$.ts"];
const inFolder = (folder: string, files: readonly string[]): string[] =>
  files.map(file => `${folder}/${file}`);

const CORE_PACKAGES = ["@vitnode/api", "@vitnode/config", "@vitnode/core"];

/** The Bun Single App with Turborepo that every new user is offered first. */
const BUN_APP = {
  absent: [
    ...NOT_YET,
    "apps/api",
    "pnpm-workspace.yaml",
    "apps/web/wrangler.jsonc",
  ],
  appDirectory: "apps/web",
  files: [
    ...DOCKER_FILES,
    "package.json",
    "turbo.json",
    ...inFolder("apps/web", SINGLE_APP_FILES),
    "apps/web/oxlint.config.ts",
  ],
  packageManager: "bun",
  runtime: "bun",
} as const;

// Every question has to be answered here: the scaffold asks about a flag that
// is left out, and nobody is there to answer.
const COMMON_ARGS = ["--docker", "--oxlint", "--skip-git", "--skip-install"];

const BUN_APP_ARGS = [
  ...["--mode", "singleApp"],
  ...["--deploy", "bun"],
  ...["--package-manager", "bun"],
  "--monorepo",
  ...COMMON_ARGS,
];

/** No flag says "without Turborepo", so that choice needs the question. */
const NO_TURBOREPO: PromptAnswer = { keys: "n", question: /TurboRepo/ };

const DOWN = "\x1b[B";

const PROFILES = {
  "bun-core": {
    ...BUN_APP,
    packages: CORE_PACKAGES,
    scaffoldArgs: [...BUN_APP_ARGS, "--no-plugins"],
    summary: "Bun, Single App with Turborepo, Docker files, no plugins",
  },
  "bun-community": {
    ...BUN_APP,
    packages: [...CORE_PACKAGES, "@vitnode/blog", "@vitnode/forum"],
    scaffoldArgs: [...BUN_APP_ARGS, "--plugins", "blog", "forum"],
    summary: "Bun, Single App with Turborepo, Docker files, Blog and Forum",
  },
  redis: {
    ...BUN_APP,
    packages: [...CORE_PACKAGES, "@vitnode/forum"],
    scaffoldArgs: [...BUN_APP_ARGS, "--plugins", "forum"],
    summary: "Bun, two servers of one site that share a Redis, Forum",
  },
  "node-blog": {
    absent: [...NOT_YET, "apps", "turbo.json", "wrangler.jsonc"],
    answers: [NO_TURBOREPO],
    appDirectory: ".",
    files: [...DOCKER_FILES, ...SINGLE_APP_FILES],
    packageManager: "npm",
    packages: [...CORE_PACKAGES, "@vitnode/blog"],
    runtime: "node",
    scaffoldArgs: [
      ...["--mode", "singleApp"],
      ...["--deploy", "node"],
      ...["--package-manager", "npm"],
      ...COMMON_ARGS,
      ...["--plugins", "blog"],
    ],
    summary: "npm and Node.js, Single App without Turborepo, Blog",
  },
  "split-forum": {
    absent: [
      ...NOT_YET,
      "apps/web/drizzle.config.ts",
      "apps/web/src/routes/api",
    ],
    appDirectory: "apps/api",
    files: [
      ...DOCKER_FILES,
      "package.json",
      "pnpm-workspace.yaml",
      "turbo.json",
      ...inFolder("apps/api", [...API_FILES, "src/index.ts"]),
      ...inFolder("apps/web", SITE_FILES),
      "apps/web/.env",
    ],
    packageManager: "pnpm",
    packages: [...CORE_PACKAGES, "@vitnode/forum"],
    // The range is written as "", which means any version. The right range of the same
    // package in `dependencies` wins, so the install is still correct.
    reportedNoSocket: true,
    reportedRanges: ["apps/web/package.json devDependencies.@vitnode/api"],
    runtime: "node",
    scaffoldArgs: [
      ...["--mode", "apiMonorepo"],
      ...["--deploy", "node"],
      ...["--package-manager", "pnpm"],
      ...COMMON_ARGS,
      ...["--plugins", "forum"],
    ],
    summary: "pnpm and Node.js, site and API as two servers, Forum",
    webDirectory: "apps/web",
  },
  api: {
    absent: [
      ...NOT_YET,
      "apps",
      "src/routes",
      "src/vitnode.config.ts",
      "turbo.json",
      "vite.config.ts",
    ],
    answers: [NO_TURBOREPO],
    appDirectory: ".",
    files: [
      ...DOCKER_FILES,
      ...API_FILES.filter(file => file !== ".env.example"),
      "src/index.ts",
    ],
    packageManager: "npm",
    packages: ["@vitnode/api", "@vitnode/config"],
    // Only the Turborepo layout of an API gets it.
    reportedFiles: [".env.example"],
    reportedNoSocket: true,
    runtime: "node",
    scaffoldArgs: [
      ...["--mode", "onlyApi"],
      ...["--deploy", "node"],
      ...["--package-manager", "npm"],
      ...COMMON_ARGS,
      "--no-plugins",
    ],
    summary: "npm and Node.js, only the API, no plugins",
  },
  interactive: {
    absent: ["apps/api", "bun.lock", "pnpm-lock.yaml", "pnpm-workspace.yaml"],
    answers: [
      { keys: "my-vitnode\r", question: /project named/ },
      { keys: `${DOWN}${DOWN}\r`, question: /package manager/ },
      { keys: "\r", question: /type of app/ },
      { keys: "y", question: /TurboRepo/ },
      { keys: "\r", question: /want to deploy/ },
      { keys: `${DOWN} \r`, question: /additional plugins/ },
      { keys: "y", question: /Oxlint/ },
      { keys: "y", question: /Docker/ },
      { keys: "y", question: /Git repository/ },
      { keys: "y", question: /install the dependencies/ },
    ],
    appDirectory: "apps/web",
    files: [
      ...DOCKER_FILES,
      ".git",
      "node_modules",
      "package-lock.json",
      "package.json",
      "turbo.json",
      ...inFolder("apps/web", SINGLE_APP_FILES),
      "apps/web/migrations",
    ],
    interactive: true,
    packageManager: "npm",
    packages: [...CORE_PACKAGES, "@vitnode/forum"],
    runtime: "node",
    scaffoldArgs: [],
    summary: "Every question of the CLI answered, which installs with npm",
  },
  plugin: {
    ...BUN_APP,
    packages: CORE_PACKAGES,
    scaffoldArgs: [...BUN_APP_ARGS, "--no-plugins"],
    summary: "Bun workspace that creates, validates and serves its own plugin",
  },
  worker: {
    absent: [...NOT_YET, ...PRODUCTION_DOCKER, "apps", "turbo.json"],
    answers: [NO_TURBOREPO],
    appDirectory: ".",
    files: [
      ...SINGLE_APP_FILES,
      ".dev.vars.example",
      "docker-compose.yml",
      "wrangler.jsonc",
    ],
    packageManager: "bun",
    packages: [...CORE_PACKAGES, "@vitnode/blog", "@vitnode/forum"],
    runtime: "worker",
    scaffoldArgs: [
      ...["--mode", "singleApp"],
      ...["--deploy", "cloudflare"],
      ...["--package-manager", "bun"],
      ...COMMON_ARGS,
      ...["--plugins", "blog", "forum"],
    ],
    summary: "Cloudflare Worker built with Bun, run in workerd, Blog and Forum",
  },
  /** Only generated, with every other shape: see `matrix/shapes.ts`. */
  shapes: {
    ...BUN_APP,
    packages: CORE_PACKAGES,
    scaffoldArgs: [...BUN_APP_ARGS, "--no-plugins"],
    summary: "Every shape generated but not installed, and the refused ones",
  },
  docker: {
    ...BUN_APP,
    packages: CORE_PACKAGES,
    scaffoldArgs: [...BUN_APP_ARGS, "--no-plugins"],
    summary: "The generated production image and Compose stack, no plugins",
  },
} as const satisfies Record<string, Profile>;

export type ProfileName = keyof typeof PROFILES;

export const PROFILE_NAMES = Object.keys(PROFILES) as ProfileName[];

export const isProfileName = (name: string): name is ProfileName =>
  Object.hasOwn(PROFILES, name);

export const profileOf = (name: ProfileName): Profile => PROFILES[name];
