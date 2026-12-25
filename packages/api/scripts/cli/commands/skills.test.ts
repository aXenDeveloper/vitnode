import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ResultEnvelope } from "../json/result";
import type { SkillsLock } from "../skills/catalog";

import { runCli } from "../index";
import {
  digestOf,
  loadSkillCatalog,
  serializeLock,
  SKILLS_LOCK_PATH,
} from "../skills/catalog";
import { createFakeRuntime } from "../testing";

const UPGRADE = ".agents/skills/vitnode-upgrade/SKILL.md";
const DEBUG = ".agents/skills/vitnode-debug/SKILL.md";

let root: string;

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};
const read = (path: string) => readFileSync(join(root, path), "utf8");

const run = async (...argv: string[]) => {
  const runtime = createFakeRuntime({ cwd: root });
  const code = await runCli(["skills", ...argv], runtime);

  return { code, errors: runtime.errors(), output: runtime.output() };
};

const runJson = async (...argv: string[]) => {
  const { code, output } = await run(...argv, "--json");

  return { code, ...(JSON.parse(output) as ResultEnvelope) };
};

const codes = ({ errors }: ResultEnvelope) => errors.map(({ code }) => code);

/** Every file with its content, to prove that nothing changed. */
const snapshot = (): Record<string, string> =>
  Object.fromEntries(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => {
        const path = join(entry.parentPath, entry.name);

        return [path, readFileSync(path, "utf8")];
      }),
  );

const readLock = () => JSON.parse(read(SKILLS_LOCK_PATH)) as SkillsLock;

/** Makes the project look like an older VitNode wrote `path` as `content`. */
const releasedAs = (path: string, content: string, current = content) => {
  write(path, current);
  const lock = readLock();
  write(
    SKILLS_LOCK_PATH,
    serializeLock({
      ...lock,
      files: { ...lock.files, [path]: digestOf(content) },
    }),
  );
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "vitnode-skills-")));
  write(
    "package.json",
    JSON.stringify({
      dependencies: { "@vitnode/api": "^2.0.0" },
      name: "shop",
      packageManager: "pnpm@11.2.0",
      scripts: { dev: "vitnode dev" },
      vitnode: { runtime: "node" },
    }),
  );
  write(
    "src/vitnode.api.config.ts",
    "export const vitNodeApiConfig = buildApiConfig({ plugins: [] });\n",
  );
  write("drizzle.config.ts", "");
  write("AGENTS.md", "# Mine\r\n\r\nKeep this.\r\n");
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("vitnode skills install", () => {
  it("previews without writing, then installs once and finds nothing more to do", async () => {
    const before = snapshot();

    expect((await run("install", "--target", "both", "--dry-run")).code).toBe(
      0,
    );
    expect(snapshot()).toEqual(before);

    expect((await run("install", "--target", "both", "--yes")).code).toBe(0);
    expect(read(UPGRADE)).toBe(read(UPGRADE.replace(".agents", ".claude")));
    expect(read("AGENTS.md")).toMatch(
      /^# Mine\r\n\r\nKeep this\.\r\n\r\n<!-- vitnode:skills:start -->\r\n/,
    );
    expect((await run("check")).code).toBe(0);

    const installed = snapshot();
    expect((await run("install", "--yes")).code).toBe(0);
    expect((await run("update", "--yes")).code).toBe(0);
    expect(snapshot()).toEqual(installed);
  });

  it("adds a named skill without adding an agent nobody chose", async () => {
    await run("install", "vitnode-debug", "--target", "agents", "--yes");
    await run("install", "vitnode-upgrade", "--yes");

    expect(readLock()).toMatchObject({
      skills: ["vitnode-debug", "vitnode-upgrade"],
      targets: ["agents"],
    });
    expect(existsSync(join(root, ".claude"))).toBe(false);
    const { data } = await runJson("check");
    expect(data).toMatchObject({
      notInstalled: expect.arrayContaining(["vitnode-testing"]) as string[],
    });
  });

  it("asks which agents, and to confirm, only with a flag on a script's terminal", async () => {
    expect(codes(await runJson("install"))).toEqual(["skills.target_required"]);
    expect(codes(await runJson("install", "--target", "claude"))).toEqual([
      "usage.confirmation_required",
    ]);
    expect(existsSync(join(root, SKILLS_LOCK_PATH))).toBe(false);
  });

  it.each([
    ["an unknown skill", ["install", "nope"], /no skill named "nope"/],
    [
      "a skill that needs a web app",
      ["install", "vitnode-admincp"],
      /doesn't fit this project/,
    ],
    ["an unknown target", ["install", "--target", "x"], /Unknown target "x"/],
  ])("refuses %s", async (_, argv, message) => {
    const { code, errors } = await run(...argv);

    expect(code).toBe(2);
    expect(errors).toMatch(message);
  });

  it("never takes over a file it didn't write", async () => {
    write(UPGRADE, "Our own guide\n");
    const before = snapshot();

    const refused = await runJson("install", "--target", "agents", "--yes");
    expect(refused.code).toBe(1);
    expect(codes(refused)).toContain("skills.unmanaged");
    expect(snapshot()).toEqual(before);

    const kept = await run(
      ..."install --target agents --keep-local vitnode-upgrade --yes".split(
        " ",
      ),
    );
    expect(kept.code).toBe(0);
    expect(read(UPGRADE)).toBe("Our own guide\n");
    expect((await run("check")).code).toBe(0);
  });

  it("explains broken markers instead of guessing the section", async () => {
    write("AGENTS.md", "<!-- vitnode:skills:end -->\n");

    const result = await runJson("install", "--target", "agents", "--yes");
    expect(codes(result)).toContain("skills.index_ambiguous");
    expect(existsSync(join(root, ".agents"))).toBe(false);
  });
});

describe("vitnode skills check and update", () => {
  beforeEach(async () => {
    await run("install", "--target", "agents", "--yes");
  });

  it("updates what is untouched, keeps local edits and restores missing files", async () => {
    const shipped = read(UPGRADE);
    releasedAs(UPGRADE, "Old release\n");
    write(DEBUG, `${read(DEBUG)}\nCall the on-call person.\n`);
    const edited = read(DEBUG);
    rmSync(join(root, ".agents/skills/vitnode-i18n/SKILL.md"));

    const drift = await runJson("check");
    expect(drift.code).toBe(1);
    expect(codes(drift).sort()).toEqual(["skills.missing", "skills.outdated"]);

    const preview = await run("update", "--dry-run");
    expect(preview.output).toContain("-Old release");
    expect(read(UPGRADE)).toBe("Old release\n");

    expect((await run("update", "--yes")).code).toBe(0);
    expect(read(UPGRADE)).toBe(shipped);
    expect(read(DEBUG)).toBe(edited);
    expect((await run("check")).code).toBe(0);
  });

  it("writes nothing while one file conflicts, until a person has merged it", async () => {
    releasedAs(DEBUG, "Old release\n");
    releasedAs(UPGRADE, "Old release\n", "Old release, edited\n");
    const before = snapshot();

    const refused = await runJson("update", "--yes");
    expect(refused.code).toBe(1);
    expect(codes(refused)).toContain("skills.conflict");
    // What there is to merge.
    expect((await run("update", "--dry-run")).output).toContain(
      "-Old release, edited",
    );
    expect(snapshot()).toEqual(before);

    write(UPGRADE, "Merged by hand\n");
    const keep = ["update", "--keep-local", "vitnode-upgrade"];
    expect((await run(...keep, "--dry-run")).code).toBe(0);
    expect(read(DEBUG)).toBe("Old release\n");
    expect((await run(...keep, "--yes")).code).toBe(0);
    expect(read(UPGRADE)).toBe("Merged by hand\n");
    expect(read(DEBUG)).not.toBe("Old release\n");
    expect((await run("update", "--yes")).output).toContain("Nothing to write");
  });

  it("finishes an update that stopped halfway", async () => {
    const shipped = read(UPGRADE);
    releasedAs(DEBUG, "Old release\n");
    // Already written, but the lock still describes the old release.
    releasedAs(UPGRADE, "Old release\n", shipped);

    expect((await run("update", "--yes")).code).toBe(0);
    expect(readLock().files[UPGRADE]).toBe(digestOf(shipped));
    expect((await run("check")).code).toBe(0);
  });

  it("ignores line endings Git changed, and keeps them in an update", async () => {
    write(DEBUG, read(DEBUG).replaceAll("\n", "\r\n"));
    expect((await run("check")).code).toBe(0);

    releasedAs(DEBUG, "Old\nrelease\n", "Old\r\nrelease\r\n");
    await run("update", "--yes");
    expect(read(DEBUG)).toContain("vitnode-debug\r\n");
  });

  it("limits an update to the named skills and records the newer catalog", async () => {
    releasedAs(DEBUG, "Old release\n");
    releasedAs(UPGRADE, "Old release\n");
    write(
      SKILLS_LOCK_PATH,
      read(SKILLS_LOCK_PATH).replace(
        /"catalogVersion": \d+/,
        '"catalogVersion": 1',
      ),
    );

    await run("update", "vitnode-debug", "--yes");
    expect(read(DEBUG)).not.toBe("Old release\n");
    expect(read(UPGRADE)).toBe("Old release\n");
    // An older CLI must not mistake the newer file for an outdated one.
    expect(readLock().catalogVersion).toBe(loadSkillCatalog().version);
  });

  it("reports a skill VitNode retired and never deletes it", async () => {
    const retired = ".agents/skills/vitnode-old/SKILL.md";
    releasedAs(retired, "Old skill\n");

    const { code, warnings } = await runJson("check");
    expect(code).toBe(0);
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: "skills.retired", path: retired }),
    );
    await run("update", "--yes");
    expect(read(retired)).toBe("Old skill\n");
  });

  it("leaves a project alone whose skills a newer VitNode wrote", async () => {
    write(
      SKILLS_LOCK_PATH,
      serializeLock({ ...readLock(), catalogVersion: 999 }),
    );

    for (const command of [["check"], ["update", "--yes"]]) {
      expect(codes(await runJson(...command))).toEqual([
        "skills.catalog_newer",
      ]);
    }
  });

  it.each([
    ["broken JSON", "{"],
    ["a path outside the skills", "../../secrets.md"],
    ["a file that is no Markdown", ".agents/skills/x/run.sh"],
  ])("refuses a lock with %s", async (_, value) => {
    write(
      SKILLS_LOCK_PATH,
      value === "{"
        ? value
        : serializeLock({ ...readLock(), files: { [value]: digestOf("") } }),
    );

    expect(codes(await runJson("update", "--yes"))).toEqual([
      "skills.lock_invalid",
    ]);
  });

  it("doesn't write through a symbolic link out of the project", async () => {
    const outside = mkdtempSync(join(tmpdir(), "vitnode-outside-"));
    rmSync(join(root, ".agents"), { recursive: true });
    symlinkSync(outside, join(root, ".agents"));

    expect(codes(await runJson("update", "--yes"))).toEqual([
      "skills.unsafe_path",
    ]);
    expect(readdirSync(outside)).toEqual([]);
    rmSync(outside, { recursive: true });
  });
});

describe("a project without skills", () => {
  it("passes the check, and update names the way to install them", async () => {
    const check = await runJson("check");
    expect(check).toMatchObject({ code: 0, data: { installed: false } });
    expect(codes(await runJson("update", "--yes"))).toEqual([
      "skills.not_installed",
    ]);
  });
});
