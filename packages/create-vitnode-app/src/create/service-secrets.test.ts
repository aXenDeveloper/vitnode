import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  planServiceSecretEnv,
  SERVICE_SECRET_ENV_FILE,
  writeServiceSecretEnv,
} from "./service-secrets.js";

const readEnv = async (path: string): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await readFile(path, "utf-8"))
      .split("\n")
      .filter(line => line && !line.startsWith("#"))
      .map(line => line.split("=", 2) as [string, string]),
  );

describe("planServiceSecretEnv", () => {
  it("gives each project different keys", () => {
    const [first] = planServiceSecretEnv("singleApp", false);
    const [second] = planServiceSecretEnv("singleApp", false);

    expect(first.values.VITNODE_CRON_SECRET).not.toBe(
      second.values.VITNODE_CRON_SECRET,
    );
    expect(first.values.VITNODE_INTERNAL_API_SECRET).not.toBe(
      second.values.VITNODE_INTERNAL_API_SECRET,
    );
  });

  it("never reuses one key for two purposes", () => {
    const [app] = planServiceSecretEnv("singleApp", false);

    expect(app.values.VITNODE_CRON_SECRET).not.toBe(
      app.values.VITNODE_INTERNAL_API_SECRET,
    );
  });

  it("shares the forwarding key between the split web server and API, and nothing else", () => {
    const [api, web] = planServiceSecretEnv("apiMonorepo", true);

    expect(api.dir).toBe("apps/api");
    expect(web.dir).toBe("apps/web");
    expect(web.values.VITNODE_INTERNAL_API_SECRET).toBe(
      api.values.VITNODE_INTERNAL_API_SECRET,
    );
    expect(Object.keys(web.values)).toEqual(["VITNODE_INTERNAL_API_SECRET"]);
  });

  it.each([
    [
      "singleApp",
      false,
      ["VITNODE_CRON_SECRET", "VITNODE_INTERNAL_API_SECRET"],
    ],
    ["onlyApi", false, ["VITNODE_CRON_SECRET"]],
  ] as const)("generates only what %s uses", (mode, monorepo, names) => {
    const [target] = planServiceSecretEnv(mode, monorepo);

    expect(Object.keys(target.values)).toEqual(names);
    expect(Object.keys(target.values)).not.toContain(
      "VITNODE_REVALIDATION_SECRET",
    );
  });

  it("writes 32-byte base64url keys", () => {
    for (const { values } of planServiceSecretEnv("apiMonorepo", true)) {
      for (const value of Object.values(values)) {
        expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(Buffer.from(value, "base64url")).toHaveLength(32);
      }
    }
  });
});

describe("writeServiceSecretEnv", () => {
  let root = "";

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "create-vitnode-secrets-"));
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  it("keeps the keys out of Git", async () => {
    await writeFile(
      join(root, ".gitignore"),
      "node_modules\n.env*\n!.env.example\n",
    );
    await writeServiceSecretEnv({ mode: "singleApp", monorepo: false, root });
    execFileSync("git", ["init", "-q"], { cwd: root });

    const ignored = execFileSync(
      "git",
      ["check-ignore", SERVICE_SECRET_ENV_FILE],
      { cwd: root, encoding: "utf8" },
    ).trim();
    expect(ignored).toBe(SERVICE_SECRET_ENV_FILE);
  });

  it("adds an ignore rule when nothing covers the file", async () => {
    await writeFile(join(root, ".gitignore"), "node_modules\n");
    await writeServiceSecretEnv({ mode: "onlyApi", monorepo: false, root });

    expect(await readFile(join(root, ".gitignore"), "utf-8")).toContain(
      `\n${SERVICE_SECRET_ENV_FILE}\n`,
    );
  });

  it.skipIf(process.platform === "win32")(
    "makes the file readable by its owner only",
    async () => {
      await writeServiceSecretEnv({ mode: "onlyApi", monorepo: false, root });

      const { mode } = await stat(join(root, SERVICE_SECRET_ENV_FILE));
      expect(mode & 0o077).toBe(0);
    },
  );

  it("leaves an existing file untouched", async () => {
    await writeFile(join(root, SERVICE_SECRET_ENV_FILE), "MINE=1\n");

    await expect(
      writeServiceSecretEnv({ mode: "onlyApi", monorepo: false, root }),
    ).resolves.toEqual([]);
    expect(await readFile(join(root, SERVICE_SECRET_ENV_FILE), "utf-8")).toBe(
      "MINE=1\n",
    );
  });

  it("writes matching forwarding keys into a split project", async () => {
    await mkdir(join(root, "apps/api"), { recursive: true });
    await mkdir(join(root, "apps/web"), { recursive: true });
    await writeFile(join(root, ".gitignore"), ".env*\n");

    await writeServiceSecretEnv({ mode: "apiMonorepo", monorepo: true, root });

    const api = await readEnv(join(root, "apps/api", SERVICE_SECRET_ENV_FILE));
    const web = await readEnv(join(root, "apps/web", SERVICE_SECRET_ENV_FILE));
    expect(web.VITNODE_INTERNAL_API_SECRET).toBe(
      api.VITNODE_INTERNAL_API_SECRET,
    );
    expect(web.VITNODE_CRON_SECRET).toBeUndefined();
  });
});
