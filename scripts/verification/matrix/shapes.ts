import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";

import { VerificationError } from "../errors.ts";
import { inspectRanges } from "../install.ts";
import { PROFILE_NAMES, profileOf } from "../profiles.ts";
import { inspectScaffold } from "../project.ts";
import { MINUTE } from "../session.ts";

/** Combinations the documentation excludes, answered in full like any other. */
const REFUSED = ["apiMonorepo", "onlyApi"] as const;

/** A Worker is one app, so the CLI has to refuse the split and API-only modes. */
export const verifyRefusals = async (session: Session): Promise<void> => {
  await session.stage("refuse Worker layouts", 2 * MINUTE, async signal => {
    for (const mode of REFUSED) {
      const name = `worker-${mode.toLowerCase()}`;
      const folder = "refused";
      const problem = await session
        .scaffold({
          args: [
            ...["--mode", mode, "--deploy", "cloudflare"],
            ...["--package-manager", "bun", "--monorepo", "--docker"],
            ...["--oxlint", "--no-plugins", "--skip-git", "--skip-install"],
          ],
          folder,
          name,
          signal,
        })
        .then(
          () => null,
          (error: unknown) => error,
        );
      if (
        !(problem instanceof VerificationError) ||
        problem.reason !== "command-failed" ||
        !problem.details
          .join("\n")
          .includes("only available for the Single App")
      ) {
        throw new VerificationError(
          "scaffold-mismatch",
          `--deploy cloudflare --mode ${mode} was not refused with its reason.`,
          problem instanceof VerificationError
            ? [problem.message, ...problem.details]
            : [String(problem)],
        );
      }
      if (existsSync(join(session.work, folder, name))) {
        throw new VerificationError(
          "scaffold-mismatch",
          `The refused ${mode} project was written anyway.`,
        );
      }
      session.check(
        `refused.${mode}`,
        "exits with an error that names the Single App, writes nothing",
      );
    }
  });
};

/** Every shape in seconds: generated and inspected, never installed. */
export const verifyShapes = async (session: Session): Promise<void> => {
  await verifyRefusals(session);
  await session.stage("generate every shape", 5 * MINUTE, async signal => {
    const seen = new Set<string>();
    for (const name of PROFILE_NAMES) {
      const profile = profileOf(name);
      const args = JSON.stringify(profile.scaffoldArgs);
      // Several profiles use one shape. The interactive one installs as well.
      if (profile.interactive || seen.has(args)) continue;
      seen.add(args);
      const directory = await session.scaffold({
        answers: profile.answers,
        args: profile.scaffoldArgs,
        folder: `shapes/${name}`,
        name: "my-vitnode",
        signal,
      });
      const shape = await inspectScaffold(directory, profile);
      const ranges = await inspectRanges(session, profile, directory);
      session.check(
        `shape.${name}`,
        `${shape}, ${String(ranges.length)} VitNode ranges`,
      );
      await rm(directory, { recursive: true });
    }
  });
  session.skip("shapes.boot", "only generated: their own rows install and run");
};
