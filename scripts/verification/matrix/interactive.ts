import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

import type { Session } from "../session.ts";

import { VerificationError } from "../errors.ts";
import { createProject, verifyDevBoot } from "../install.ts";
import { profileOf } from "../profiles.ts";
import { listMigrations } from "../project.ts";
import { MINUTE } from "../session.ts";

/**
 * Nothing on the command line: every question is asked and answered, and the
 * CLI itself installs with npm, generates the first migration and commits.
 */
export const verifyInteractive = async (session: Session): Promise<void> => {
  const profile = profileOf("interactive");
  const { check, stage } = session;
  // The private home folder has nobody's name in it, and Git needs one.
  await writeFile(
    join(session.env.HOME, ".gitconfig"),
    "[user]\n\tname = Synthetic Customer\n\temail = customer@example.test\n",
  );
  const project = await createProject(session, profile);

  await stage("what the CLI did itself", MINUTE, async signal => {
    // “Success!” is printed next to the warnings, so it proves nothing.
    const printed = stripVTControlCharacters(
      await readFile(session.log("scaffold-app"), "utf8"),
    );
    const warnings = printed
      .split("\n")
      .filter(line => /couldn’t|skipped git|isn’t installed/i.test(line));
    if (warnings.length > 0 || !printed.includes("Success!")) {
      throw new VerificationError(
        "scaffold-mismatch",
        "The interactive setup ended with a warning.",
        warnings,
      );
    }
    const migrations = await listMigrations(project, profile);
    if (migrations.length !== 1) {
      throw new VerificationError(
        "scaffold-mismatch",
        `The setup left ${String(migrations.length)} migrations instead of the first one.`,
      );
    }
    check("interactive.migration", migrations.join(", "));

    const git = async (...args: string[]) =>
      (
        await session.run({
          args,
          command: "git",
          cwd: project,
          log: "git",
          reason: "command-failed",
          signal,
        })
      ).output
        .trim()
        .split("\n");
    const committed = new Set(await git("ls-files"));
    const wanted = [
      "package-lock.json",
      `${profile.appDirectory}/migrations/${migrations[0]}/migration.sql`,
    ];
    const missing = wanted.filter(file => !committed.has(file));
    const leaked = [...committed].filter(file =>
      /(?:^|\/)(?:node_modules\/|\.env$)/.test(file),
    );
    if (missing.length > 0 || leaked.length > 0) {
      throw new VerificationError(
        "scaffold-mismatch",
        "The first commit holds the wrong files.",
        [
          ...missing.map(file => `missing ${file}`),
          ...leaked.map(file => `committed ${file}`),
        ],
      );
    }
    check(
      "interactive.commit",
      `${(await git("log", "--format=%s")).join(", ")}: ${String(committed.size)} files with the lockfile and the migration`,
    );
  });

  await verifyDevBoot(session, profile, project);
};
