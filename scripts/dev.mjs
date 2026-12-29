import { spawnSync } from "node:child_process";

const apps = ["demo", "api"];
const profiles = {
  light: apps,
  core: [...apps, "@vitnode/core", "@vitnode/api"],
  blog: [...apps, "@vitnode/blog"],
  forum: [...apps, "@vitnode/forum"],
  course: [...apps, "@vitnode/course"],
  all: [],
  check: [],
};

const [profile = "core", ...args] = process.argv.slice(2);
if (!Object.hasOwn(profiles, profile)) throw new Error("Unknown dev profile");

const env = { ...process.env };
if (profile === "check") env.VITNODE_DEV_TYPECHECK = "1";
else env.VITNODE_DEV_TYPECHECK ??= "0";
if (profile === "light") {
  env.VITNODE_DEV_DEVTOOLS ??= "0";
  env.VITNODE_DEV_PREBUNDLE ??= "minimal";
  env.VITNODE_DEV_SOURCEMAPS ??= "0";
}

function turbo(...tasks) {
  const result = spawnSync("bun", ["run", "turbo", ...tasks], {
    env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Passing --no-db-prepare to a normal Turbo dev run also changes the hashes
// of its build dependencies. Prepare them once with bounded concurrency, then
// run only the persistent tasks. Their concurrency must fit all the watchers.
const dry = args.includes("--dry-run") ? ["--dry"] : [];
turbo(
  "build:scripts",
  "build:plugins",
  "api#db:prepare",
  "--concurrency=2",
  ...dry,
);
turbo(
  "dev",
  "--only",
  ...profiles[profile].map(name => `--filter=${name}`),
  ...dry,
  "--",
  "--no-db-prepare",
  ...args.filter(arg => arg !== "--dry-run"),
);
