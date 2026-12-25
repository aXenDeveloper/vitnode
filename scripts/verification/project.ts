import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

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
  const vite = await readFile(join(appRoot, "vite.config.ts"), "utf8");
  const missingScripts = (manifest: GeneratedManifest, names: string[]) =>
    names.filter(name => manifest.scripts?.[name] === undefined);

  problems.push(
    ...missingScripts(root, ["build", "db:migrate", "dev", "start"]).map(
      name => `package.json has no "${name}" script`,
    ),
    ...missingScripts(app, [
      "build",
      "db:migrate",
      "db:prepare",
      "dev",
      "start",
    ]).map(name => `${profile.appDirectory} has no "${name}" script`),
  );
  if (!/^bun@\d/.test(root.packageManager ?? "")) {
    problems.push(`packageManager is ${root.packageManager ?? "not set"}`);
  }
  if (app.vitnode?.runtime !== "bun" || !vite.includes('preset: "bun"')) {
    problems.push(`${profile.appDirectory} is not set up to run on Bun`);
  }
  if (problems.length > 0) {
    throw mismatch("The generated project is incomplete.", problems);
  }

  return `${String(profile.files.length)} expected files, ${root.packageManager ?? ""}, runtime bun`;
};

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
    if (path.split(sep).includes("node_modules")) continue;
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
  const appRoot = join(projectRoot, profile.appDirectory);
  if (!existsSync(join(appRoot, "src/generated/plugin-routes.gen.ts"))) {
    throw mismatch("The app has no generated plugin registry.", []);
  }
  const imported = await importedPackages(appRoot);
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
 * Writes the app's `.env` from its own `.env.example`, the way the setup guide
 * does. Every variable replaced here has to exist in the template, so a renamed
 * one fails instead of being ignored by the app.
 */
export const configureProject = async ({
  databaseUrl,
  origin,
  port,
  profile,
  projectRoot,
}: {
  databaseUrl: string;
  origin: string;
  port: number;
  profile: Profile;
  projectRoot: string;
}): Promise<{ secrets: string[] }> => {
  const appRoot = join(projectRoot, profile.appDirectory);
  const cronSecret = randomBytes(32).toString("hex");
  const values = new Map<string, null | string>([
    ["CRON_SECRET", cronSecret],
    ["POSTGRES_URL", databaseUrl],
    // The guide: delete it to run without Redis.
    ["REDIS_URL", null],
    ["VITNODE_WEB_URL", origin],
  ]);
  const lines: string[] = [];
  for (const line of (
    await readFile(join(appRoot, ".env.example"), "utf8")
  ).split(/\r?\n/)) {
    const name = /^([A-Z0-9_]+)=/.exec(line)?.[1];
    const value = name === undefined ? undefined : values.get(name);
    if (name === undefined || value === undefined) {
      lines.push(line);
      continue;
    }
    if (value !== null) lines.push(`${name}=${value}`);
    values.delete(name);
  }
  if (values.size > 0) {
    throw mismatch(
      ".env.example no longer has the variables the setup guide changes.",
      [...values.keys()],
    );
  }
  // Turbo's strict mode drops PORT from the shell, but the CLI reads `.env`.
  lines.push(`PORT=${String(port)}`, "");
  await writeFile(join(appRoot, ".env"), lines.join("\n"), { mode: 0o600 });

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
