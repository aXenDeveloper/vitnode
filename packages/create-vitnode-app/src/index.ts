#!/usr/bin/env node
import { Command, Option } from "commander";
import { basename, resolve } from "node:path";
import color from "picocolors";

import { createVitNode } from "./create/create-vitnode.js";
import { OFFICIAL_PLUGIN_IDS } from "./create/official-plugins.js";
import { packageJson } from "./helpers/get-package-json.js";
import {
  isSupportedNodeVersion,
  supportedNodeRangeLabel,
} from "./helpers/node-version.js";
import { askText } from "./helpers/prompts.js";
import { validateNpmName } from "./helpers/validate-pkg.js";
import { createPlugin } from "./plugin/index.js";
import { createQuestionsCli } from "./questions.js";
import { validationProject } from "./validation.js";

if (!isSupportedNodeVersion(process.versions.node)) {
  console.error(
    color.red(
      `\nError: VitNode requires Node.js ${supportedNodeRangeLabel}.\nYou’re using Node.js ${process.versions.node}\n`,
    ),
  );
  process.exit(1);
}

process.on("uncaughtException", (error: Error) => {
  console.error(color.red("create-vitnode-app stopped because of an error:"));
  console.error(color.red(error.stack ?? error.message));
  process.exit(1);
});

const DEFAULT_PROJECT_NAME = "my-vitnode";

const init = async () => {
  let projectPath = "";

  const program = new Command()
    .version(packageJson.version ?? "0.1.0")
    .argument("[project-directory]")
    .usage(`${color.green("[project-directory]")} [options]`)
    .action(name => {
      projectPath = name;
    });

  program.addOption(
    new Option(
      "--package-manager <package-manager>",
      "Specify the package manager to use",
    ).choices(["npm", "pnpm", "bun"]),
  );
  program.option("--oxlint", "Initialize with Oxlint & Oxfmt config.");
  program.option(
    "--skip-install",
    "Skip installing packages after initializing the project.",
  );
  program.option(
    "--skip-git",
    "Skip initializing a git repository in the project.",
  );
  program.addOption(
    new Option(
      "--mode <mode>",
      "What type of app do you want to create?",
    ).choices(["singleApp", "apiMonorepo", "onlyApi"]),
  );
  program.addOption(
    new Option(
      "--deploy <target>",
      "What the app runs on: node, bun, or cloudflare (Single App only).",
    ).choices(["node", "bun", "cloudflare"]),
  );
  program.addOption(
    new Option(
      "--plugins <plugins...>",
      "Install first-party plugins in the new app.",
    ).choices(OFFICIAL_PLUGIN_IDS),
  );
  program.option("--no-plugins", "Create the app without additional plugins.");
  program.option("--monorepo", "Create project with monorepo structure.");
  program.option("--docker", "Initialize with Docker support.");
  program.option(
    "--no-skills",
    "Leave out the project skills for coding agents. AGENTS.md is still written.",
  );
  program.addOption(
    new Option(
      "--skills-target <target>",
      "Where to write the skills: .agents/skills, .claude/skills or both.",
    )
      .choices(["agents", "claude", "both"])
      .default("both"),
  );
  program.option("--plugin", "Create a plugin.");

  program.parse(process.argv);

  const opts = program.opts();
  if (opts.plugin) {
    await createPlugin({ projectPath, program });

    return;
  }

  if (!projectPath) {
    projectPath = await askText({
      message: "What is your project named?",
      placeholder: DEFAULT_PROJECT_NAME,
      defaultValue: DEFAULT_PROJECT_NAME,
      // An empty answer takes the default, and clack validates before it
      // fills the default in - so the default is what gets checked.
      validate: (name = "") => {
        const validation = validateNpmName({
          name: basename(resolve(name === "" ? DEFAULT_PROJECT_NAME : name)),
        });
        if (validation.valid) return undefined;

        return `Invalid project name: ${validation.problems[0]}`;
      },
    });
  }

  const { appName, root } = await validationProject(projectPath);
  // The folder is checked before the questions are asked.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const options = await createQuestionsCli(program);
  await createVitNode({
    appName,
    root,
    ...options,
  });
};

await init();
