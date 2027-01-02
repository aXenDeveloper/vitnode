import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hasStartScript, startScript } from "./start-script.js";

let root = "";

const write = (path: string, content = "", mode = 0o644) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content, { mode });
};

const log = () => readFileSync(join(root, "calls.log"), "utf-8").split("\n");

/** Runs the script with stand-ins that record their calls. */
const run = (env: Record<string, string> = {}) => {
  rmSync(join(root, "calls.log"), { force: true });
  execFileSync("sh", [join(root, "start.sh")], {
    cwd: tmpdir(),
    env: { PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}`, ...env },
  });
  const calls = log().filter(line => line !== "");

  return { built: calls.some(line => line.startsWith("bun run build")), calls };
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-start-"));
  write(
    "start.sh",
    startScript({ deploy: "node", mode: "singleApp", packageManager: "bun" }),
  );
  const record = `echo "$(basename "$0") $* $POSTGRES_URL" >> "${root}/calls.log"`;
  write(
    "bin/bun",
    `#!/bin/sh\n${record}\nmkdir -p "${root}/.output"\ntouch "${root}/.output/nitro.json"\n`,
  );
  write("node_modules/.bin/vitnode", `#!/bin/sh\n${record}\n`);
  chmodSync(join(root, "bin/bun"), 0o755);
  chmodSync(join(root, "node_modules/.bin/vitnode"), 0o755);
  write("src/routes/index.tsx");
  write("package.json", "{}");
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe.skipIf(process.platform === "win32")("start.sh", () => {
  it("builds once, then again only after a source changed", () => {
    expect(run()).toMatchObject({
      built: true,
      calls: ["bun run build ", "vitnode db migrate --yes ", "vitnode start "],
    });
    expect(run().built).toBe(false);

    const later = new Date(Date.now() + 60_000);
    for (const path of ["src/generated/a.ts", "public/uploads/a.png"]) {
      write(path);
      utimesSync(join(root, path), later, later);
    }
    expect(run().built).toBe(false);

    for (const path of ["src/routes/index.tsx", "plugins/shop/server.ts"]) {
      write(path);
      utimesSync(join(root, path), later, later);
      expect(run().built).toBe(true);
      rmSync(join(root, path));
    }
  });

  it("uses DATABASE_URL of the shell unless POSTGRES_URL is set too", () => {
    expect(run({ DATABASE_URL: "postgres://a" }).calls).toContain(
      "vitnode start postgres://a",
    );
    expect(
      run({ DATABASE_URL: "postgres://a", POSTGRES_URL: "postgres://b" }).calls,
    ).toContain("vitnode start postgres://b");
  });

  it("gives cron a random secret only when nothing sets one", () => {
    const secretOf = (env: Record<string, string> = {}) =>
      run(env).calls.at(-1)?.split(" ").at(-1);
    write(
      "node_modules/.bin/vitnode",
      `#!/bin/sh\necho "$* $CRON_SECRET" >> "${root}/calls.log"\n`,
      0o755,
    );

    expect(secretOf()).toMatch(/^[\da-f-]{36}$/);
    expect(secretOf({ CRON_SECRET: "mine" })).toBe("mine");
    write(".env", "CRON_SECRET=from-file\n");
    expect(secretOf()).toBe("");
  });

  it("stops, and shows why, when the build fails", () => {
    write("bin/bun", "#!/bin/sh\necho broken import\nexit 1\n");

    expect(() => run()).toThrow();
    expect(existsSync(join(root, "calls.log"))).toBe(false);
  });
});

it("is written for single apps with a server of their own", () => {
  expect(hasStartScript({ deploy: "node", mode: "singleApp" })).toBe(true);
  expect(hasStartScript({ deploy: "cloudflare", mode: "singleApp" })).toBe(
    false,
  );
  expect(hasStartScript({ deploy: "node", mode: "apiMonorepo" })).toBe(false);
});
