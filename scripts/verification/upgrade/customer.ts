import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Release } from "../packages/registry.ts";
import type { Session } from "../session.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { verifyInstalledTree } from "../packages/installed-tree.ts";
import { type Profile, profileOf } from "../profiles.ts";
import {
  addPolish,
  configureCustomerApp,
  CUSTOMER_PACKAGES,
  editFile,
} from "../sites/customer-app.ts";

export const PROFILE_NAME = "bun-community";

/** Blog and Forum, plus the email and upload setup the guides describe. */
export const PROFILE: Profile = {
  ...profileOf(PROFILE_NAME),
  packages: [...profileOf(PROFILE_NAME).packages, ...CUSTOMER_PACKAGES],
};

/**
 * The same session, but everything about packages means the earlier release:
 * its own scaffold runs, and its own tarballs are what has to be installed.
 */
export const baselineSession = (
  session: Session,
  { candidate, directory }: Release,
): Session => {
  let cli: Promise<string> | undefined;
  const installCli = async (signal: AbortSignal): Promise<string> => {
    const { scaffold: name, version } = candidate.target;
    const root = join(session.work, "baseline-cli");
    await mkdir(root);
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ dependencies: { [name]: version }, private: true }),
    );
    await session.install({ cwd: root, log: "install-baseline-cli", signal });
    await verifyInstalledTree({
      candidate,
      checkoutRoot: session.root,
      directory,
      expected: [name],
      projectRoot: root,
      temporary: session.env.TMPDIR,
    });
    const installed = join(root, "node_modules", name);
    const { bin } = JSON.parse(
      await readFile(join(installed, "package.json"), "utf8"),
    ) as { bin: Record<string, string> };

    return join(installed, bin[name]);
  };

  return {
    ...session,
    candidate,
    candidateDirectory: directory,
    scaffold: async ({ args, folder, name, signal }) => {
      cli ??= installCli(signal);
      const entry = await cli;
      const parent = join(session.work, folder);
      await mkdir(parent, { recursive: true });
      const { output } = await session.run({
        args: [entry, name, ...args],
        command: "node",
        cwd: parent,
        log: "scaffold-baseline",
        reason: "command-failed",
        signal,
      });
      if (output.includes("setup cancelled")) {
        throw new VerificationError(
          "prompt-unanswered",
          `The scaffold of ${candidate.target.version} asked a question the profile does not answer.`,
          output.split("\n").slice(-12),
        );
      }

      return join(parent, name);
    },
  };
};

/** The guides' email and storage setup, with the given release's packages. */
export const followSetupGuides = async (
  session: Session,
  project: string,
): Promise<void> => {
  await configureCustomerApp(session, join(project, PROFILE.appDirectory), {
    shop: false,
  });
};

/** A page the customer wrote, linked from their own menu entry. */
export const PAGE = {
  heading: "Tide times at the north pier",
  link: "Tide times",
  path: "/tide-times",
};

const ROUTE = `import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@vitnode/core/tanstack/metadata";

export const Route = createFileRoute("/_main/tide-times")({
  component: TideTimes,
  head: () => pageHead({ title: "Tide times" }),
});

function TideTimes() {
  return (
    <main className="container mx-auto p-4">
      <h1 className="text-2xl font-semibold">${PAGE.heading}</h1>
      <p className="text-muted-foreground">High water at noon and midnight.</p>
    </main>
  );
}
`;

/** What tells that the customer's stylesheet is the one being served. */
export const RADIUS = "0.3125rem";

/** Files the customer wrote or changed. An upgrade must not touch them. */
export const OWN_FILES = [
  ".env",
  "src/locales/app.ts",
  "src/locales/app/en.json",
  "src/locales/app/pl.json",
  "src/routes/_main/tide-times.tsx",
  "src/styles.css",
  "src/vitnode.api.config.ts",
  "src/vitnode.config.ts",
];

/**
 * A second language, a page, a menu entry, a reworded text and a rounder or
 * squarer look: small changes in the files the scaffold gives to the customer.
 */
export const makeItTheirs = async (
  session: Session,
  project: string,
  signal: AbortSignal,
): Promise<void> => {
  const app = join(project, PROFILE.appDirectory);
  await writeFile(join(app, "src/routes/_main/tide-times.tsx"), ROUTE);
  await appendFile(
    join(app, "src/styles.css"),
    `
:root {
  --radius: ${RADIUS};
}
`,
  );
  await editFile(join(app, "src/locales/app/en.json"), [
    ['"title": "Welcome"', '"title": "Welcome aboard"'],
    [
      '"discover": "Discover"',
      `"tides": ${JSON.stringify(PAGE.link)},\n      "discover": "Discover"`,
    ],
  ]);
  await editFile(join(app, "src/vitnode.config.ts"), [
    [
      '      { href: "/discover",',
      `      { href: "${PAGE.path}", icon: CompassIcon, title: "app.menu.tides" },\n      { href: "/discover",`,
    ],
  ]);
  await addPolish(session, { appRoot: app, signal });
};

/** One hash per file of the customer's, by its path in the app. */
export const digestOwnFiles = async (
  project: string,
): Promise<Record<string, string>> =>
  Object.fromEntries(
    await Promise.all(
      OWN_FILES.map(async file => [
        file,
        createHash("sha256")
          .update(await readFile(join(project, PROFILE.appDirectory, file)))
          .digest("hex"),
      ]),
    ),
  ) as Record<string, string>;

export const expectOwnFiles = async (
  project: string,
  before: Record<string, string>,
): Promise<void> => {
  expectEqual(
    "upgrade-mismatch",
    "The upgrade changed the customer's own files.",
    await digestOwnFiles(project),
    before,
  );
};
