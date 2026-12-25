import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";

import type { Profile } from "./profiles.ts";

import { VerificationError } from "./errors.ts";

interface GeneratedManifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  packageManager?: string;
  scripts?: Record<string, string>;
  vitnode?: { runtime?: string };
}

const readManifest = async (path: string): Promise<GeneratedManifest> =>
  JSON.parse(await readFile(path, "utf8")) as GeneratedManifest;

const mismatch = (message: string, details: string[]): VerificationError =>
  new VerificationError("scaffold-mismatch", message, details);

/** Whether the generated project has the shape the profile asked for. */
export const inspectScaffold = async (
  projectRoot: string,
  profile: Profile,
): Promise<string> => {
  const problems = [
    ...profile.files
      .filter(file => !existsSync(join(projectRoot, file)))
      .map(file => `missing ${file}`),
    ...profile.absent
      .filter(file => existsSync(join(projectRoot, file)))
      .map(file => `unexpected ${file}`),
  ];
  if (problems.length > 0) {
    throw mismatch("The scaffold wrote another project shape.", problems);
  }

  const appRoot = join(projectRoot, profile.appDirectory);
  const root = await readManifest(join(projectRoot, "package.json"));
  const app = await readManifest(join(appRoot, "package.json"));
  const viteConfig = join(
    projectRoot,
    profile.webDirectory ?? profile.appDirectory,
    "vite.config.ts",
  );
  const vite = existsSync(viteConfig)
    ? await readFile(viteConfig, "utf8")
    : null;
  const missingScripts = (manifest: GeneratedManifest, names: string[]) =>
    names.filter(name => manifest.scripts?.[name] === undefined);

  // A Worker is not a server `start` could run.
  const start = profile.runtime === "worker" ? "preview" : "start";
  problems.push(
    ...missingScripts(root, ["build", "db:migrate", "dev", start]).map(
      name => `package.json has no "${name}" script`,
    ),
    ...missingScripts(app, [
      "build",
      "db:migrate",
      "db:prepare",
      "dev",
      start,
    ]).map(name => `${profile.appDirectory} has no "${name}" script`),
  );
  // The one shape without the field is an API on its own, with no Turborepo.
  const unpinned = vite === null && profile.appDirectory === ".";
  if (
    !(unpinned && root.packageManager === undefined) &&
    !root.packageManager?.startsWith(`${profile.packageManager}@`)
  ) {
    problems.push(`packageManager is ${root.packageManager ?? "not set"}`);
  }
  // Everything about a Worker but the build itself runs on Node.js.
  const tooling = profile.runtime === "worker" ? "node" : profile.runtime;
  const preset =
    vite === null ? undefined : /preset: "([\w-]+)"/.exec(vite)?.[1];
  if (
    app.vitnode?.runtime !== tooling ||
    (vite !== null &&
      preset !==
        { bun: "bun", node: undefined, worker: "cloudflare-module" }[
          profile.runtime
        ])
  ) {
    problems.push(
      `${profile.appDirectory} is not set up to run on ${profile.runtime}`,
    );
  }
  if (problems.length > 0) {
    throw mismatch("The generated project is incomplete.", problems);
  }

  return `${String(profile.files.length)} expected files, ${root.packageManager ?? `${profile.packageManager} without a pinned version`}, runtime ${profile.runtime}`;
};

/** Installed for the host app; every other VitNode package is a plugin. */
const HOST_PACKAGES = new Set([
  "@vitnode/api",
  "@vitnode/config",
  "@vitnode/core",
  "@vitnode/nodemailer",
]);

/** Build output names packages in comments and copies of their code. */
const NOT_SOURCES = new Set([
  ".nitro",
  ".output",
  ".turbo",
  ".wrangler",
  "dist",
  "node_modules",
]);

/** Every VitNode package the app's own sources and registries name. */
const importedPackages = async (
  directory: string,
): Promise<Map<string, string>> => {
  const found = new Map<string, string>();
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });

  for (const entry of entries) {
    const path = join(entry.parentPath, entry.name);
    if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) continue;
    if (path.split(sep).some(part => NOT_SOURCES.has(part))) continue;
    const source = await readFile(path, "utf8");
    for (const [name] of source.matchAll(/@vitnode\/[a-z0-9-]+/g)) {
      found.set(name, relative(directory, path));
    }
  }

  return found;
};

/**
 * Fails when the app names a VitNode package nobody asked for. Run after the
 * first boot, so it also reads the registries `vitnode dev` generates.
 */
export const inspectImports = async (
  projectRoot: string,
  profile: Profile,
): Promise<string> => {
  const { appDirectory, webDirectory } = profile;
  const site = join(projectRoot, webDirectory ?? appDirectory);
  if (
    existsSync(join(site, "vite.config.ts")) &&
    !existsSync(join(site, "src/generated/plugin-routes.gen.ts"))
  ) {
    throw mismatch("The app has no generated plugin registry.", []);
  }
  const imported = new Map<string, string>();
  for (const app of [appDirectory, ...(webDirectory ? [webDirectory] : [])]) {
    const root = join(projectRoot, app);
    (await importedPackages(root)).forEach((file, name) => {
      imported.set(name, join(app, file));
    });
    // Both halves of a plugin have to be registered, or it only half works.
    const missing = ["src/vitnode.config.ts", "src/vitnode.api.config.ts"]
      .filter(file => existsSync(join(root, file)))
      .flatMap(file => {
        const source = readFileSync(join(root, file), "utf8");

        return profile.packages
          .filter(name => !HOST_PACKAGES.has(name))
          .filter(name => !source.includes(`from "${name}/config`))
          .map(name => `${name} in ${join(app, file)}`);
      });
    if (missing.length > 0) {
      throw mismatch("A requested plugin is not registered.", missing);
    }
  }
  const unrequested = [...imported].filter(
    ([name]) => !profile.packages.includes(name),
  );
  if (unrequested.length > 0) {
    throw mismatch(
      "The app imports VitNode packages that were not requested.",
      unrequested.map(([name, file]) => `${name} in ${file}`),
    );
  }

  return [...imported.keys()].sort().join(", ");
};

/**
 * Writes an environment file from its template, the way the setup guide does.
 * Every variable replaced here has to exist in the template, so a renamed one
 * fails instead of being ignored by the app. `null` removes a line.
 */
export const fillEnvironment = async ({
  extra = {},
  target,
  template,
  values,
}: {
  /** Variables the template does not have. */
  extra?: Record<string, string>;
  target: string;
  /** `null` for a project whose template is reported missing. */
  template: null | string;
  values: Record<string, null | string>;
}): Promise<void> => {
  const missing = new Map(Object.entries(values));
  const lines: string[] = [];
  const text =
    template === null
      ? Object.keys(values)
          .map(name => `${name}=`)
          .join("\n")
      : await readFile(template, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const name = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    const value = name === undefined ? undefined : missing.get(name);
    if (name === undefined || value === undefined) {
      lines.push(line);
      continue;
    }
    if (value !== null) lines.push(`${name}=${value}`);
    missing.delete(name);
  }
  if (missing.size > 0) {
    throw mismatch(
      `${basename(template ?? target)} no longer has the variables the setup guide changes.`,
      [...missing.keys()],
    );
  }
  lines.push(
    ...Object.entries(extra).map(([name, value]) => `${name}=${value}`),
    "",
  );
  await writeFile(target, lines.join("\n"), { mode: 0o600 });
};

/** Writes the `.env` of the app that owns the schema. */
export const configureProject = async ({
  cronSecret = randomBytes(32).toString("hex"),
  databaseUrl,
  extra = {},
  origin,
  port,
  profile,
  projectRoot,
  redis,
}: {
  cronSecret?: string;
  databaseUrl: string;
  /** Variables of adapters the site owner added. */
  extra?: Record<string, string>;
  /** Where visitors open the site. */
  origin: string;
  port: number;
  profile: Profile;
  projectRoot: string;
  redis?: { password: string; url: string };
}): Promise<{ secrets: string[] }> => {
  const appRoot = join(projectRoot, profile.appDirectory);
  const template = join(appRoot, ".env.example");
  const withoutTemplate =
    profile.reportedFiles?.includes(".env.example") && !existsSync(template);
  await fillEnvironment({
    // Turbo's strict mode drops PORT from the shell, but the CLI reads `.env`.
    extra: { PORT: String(port), ...extra },
    target: join(appRoot, ".env"),
    template: withoutTemplate ? null : template,
    values: {
      CRON_SECRET: cronSecret,
      POSTGRES_URL: databaseUrl,
      // The guide: delete it to run without Redis.
      REDIS_URL: redis?.url ?? null,
      VITNODE_WEB_URL: origin,
      ...(redis === undefined ? {} : { REDIS_PASSWORD: redis.password }),
    },
  });

  return { secrets: [cronSecret, databaseUrl] };
};

/** The migration folders the app has, oldest first. */
export const listMigrations = async (
  projectRoot: string,
  profile: Profile,
): Promise<string[]> => {
  const directory = join(projectRoot, profile.appDirectory, "migrations");
  if (!existsSync(directory)) return [];

  return (await readdir(directory, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
};

/**
 * Recognises the registration page by what a browser and a password manager
 * rely on, not by its wording: one form with an email, a new password and a
 * submit button.
 */
export const inspectRegistrationPage = async (
  origin: string,
  signal: AbortSignal,
): Promise<string> => {
  const response = await fetch(`${origin}/register`, {
    headers: { accept: "text/html" },
    redirect: "manual",
    signal,
  });
  const html = await response.text();
  const form = /<form\b[\s\S]*?<\/form>/i.exec(html)?.[0] ?? "";
  const missing = Object.entries({
    "an email field": /<input\b[^>]*autocomplete="email"/i,
    "a new password field": /<input\b[^>]*autocomplete="new-password"/i,
    "a submit button": /<button\b[^>]*type="submit"/i,
  })
    .filter(([, pattern]) => !pattern.test(form))
    .map(([name]) => `no ${name}`);

  if (response.status !== 200 || missing.length > 0) {
    throw new VerificationError(
      "page-unrecognized",
      `/register answered ${String(response.status)} without a registration form.`,
      missing,
    );
  }

  return `200 with email, new password and submit (${String(html.length)} bytes)`;
};
