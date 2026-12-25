import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";

import { VerificationError } from "../errors.ts";
import { createProject, verifyPackages } from "../install.ts";
import { type Profile, profileOf } from "../profiles.ts";
import { MINUTE } from "../session.ts";
import { Visitor } from "./client.ts";
import { verifyProduction } from "./production.ts";

const PLUGIN = "harbour-notes";

const createPlugin = async (
  session: Session,
  profile: Profile,
  project: string,
): Promise<void> => {
  const { check, stage } = session;
  const app = join(project, profile.appDirectory);
  await stage("create a plugin", 6 * MINUTE, async signal => {
    // Run in the workspace's root, as the documentation says.
    const directory = await session.scaffold({
      answers: [{ keys: "y", question: /install the dependencies/ }],
      args: ["--plugin"],
      folder: "app/my-vitnode",
      name: PLUGIN,
      signal,
    });
    // The CLI writes to `plugins/`, whatever folder it was started from.
    const plugin = join(project, "plugins", PLUGIN);
    const manifest = JSON.parse(
      await readFile(join(app, "package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    const registered = async (file: string, half: string) =>
      (await readFile(join(app, "src", file), "utf8")).includes(
        `from "${PLUGIN}/${half}"`,
      );
    const problems = [
      ...(existsSync(directory) ? [`${PLUGIN} is in the wrong folder`] : []),
      ...(existsSync(join(plugin, "dist/src/config.js"))
        ? []
        : ["the CLI installed but did not build the plugin"]),
      ...(manifest.dependencies[PLUGIN] === "workspace:*"
        ? []
        : [
            `the app depends on "${manifest.dependencies[PLUGIN] ?? "nothing"}"`,
          ]),
      ...((await registered("vitnode.config.ts", "config"))
        ? []
        : ["the site half is not registered"]),
      ...((await registered("vitnode.api.config.ts", "config.api"))
        ? []
        : ["the API half is not registered"]),
    ];
    if (problems.length > 0) {
      throw new VerificationError(
        "scaffold-mismatch",
        "--plugin left an incomplete plugin.",
        problems,
      );
    }
    check(
      "plugin.created",
      `plugins/${PLUGIN} built, a workspace dependency of the app, registered in both configs`,
    );
  });
  // The plugin brought dependencies and a second install.
  await verifyPackages(session, profile, project, " (with plugin)");

  await stage("validate the plugin", 3 * MINUTE, async signal => {
    const vitnode = async (...args: string[]) =>
      (
        await session.run({
          args,
          command: join(app, "node_modules/.bin/vitnode"),
          cwd: app,
          log: "plugin-cli",
          reason: "command-failed",
          signal,
        })
      ).output;
    const validated = await vitnode("plugin", "validate", PLUGIN);
    const listed = await vitnode("plugin", "list");
    const row = listed.split("\n").find(line => line.includes(PLUGIN)) ?? "";
    if (
      !validated.includes("1 plugin valid") ||
      !row.includes("workspace") ||
      row.includes("not configured")
    ) {
      throw new VerificationError(
        "command-failed",
        "The installed CLI does not accept the new plugin.",
        [...validated.split("\n"), row],
      );
    }
    check("plugin.valid", `1 plugin valid, listed as ${row.trim()}`);

    const { code, output } = await session.run({
      args: ["run", "test"],
      command: profile.packageManager,
      cwd: join(project, "plugins", PLUGIN),
      log: "plugin-test",
      signal,
    });
    if (code !== 0) {
      throw new VerificationError(
        "command-failed",
        "The plugin's own first test fails.",
        output.split("\n").slice(-20),
      );
    }
    check("plugin.test", "the generated test passes");
  });
};

/** `--plugin` in a generated workspace, up to a page and an endpoint. */
export const verifyPlugin = async (session: Session): Promise<void> => {
  const profile = profileOf("plugin");
  const project = await createProject(session, profile);
  await createPlugin(session, profile, project);
  await verifyProduction(session, {
    profile,
    project,
    whileRunning: async ({ address, signal }) => {
      const guest = new Visitor("a guest", address, signal);
      const { message } = await guest.send<{ message: string }>(
        "GET",
        `/api/${PLUGIN}/hello`,
      );
      const html = await guest.page(`/${PLUGIN}`);
      if (!message.includes(PLUGIN) || !html.includes(message)) {
        throw new VerificationError(
          "unexpected",
          "The plugin's page does not show what its endpoint answers.",
          [message],
        );
      }
      session.check(
        "plugin.served",
        `/${PLUGIN} is server-rendered with “${message}” from its own endpoint`,
      );
    },
  });
  session.skip(
    "plugin.removal",
    "the CLI cannot remove a plugin and no guide says what happens to its tables, so there is no contract to check",
  );
};
