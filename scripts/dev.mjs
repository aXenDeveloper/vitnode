import { spawnSync } from "node:child_process";

const apps = ["web", "api"];
const profiles = {
  light: apps,
  core: [...apps, "@vitnode/core", "@vitnode/api"],
  blog: [...apps, "@vitnode/blog"],
  forum: [...apps, "@vitnode/forum"],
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

// All packages still need their initial dist. Limit concurrent compilers here
// only. A persistent task must never hold a slot needed by another watcher.
const dry = args.includes("--dry-run");
if (!dry) {
  turbo("build:scripts");
  turbo("build:plugins", "--concurrency=2");
}
turbo(
  "dev",
  ...profiles[profile].map(name => `--filter=${name}`),
  ...(dry ? ["--dry=json"] : []),
  "--",
  "--no-db-prepare",
  ...args.filter(arg => arg !== "--dry-run"),
);
