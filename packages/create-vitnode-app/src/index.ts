#!/usr/bin/env node
import "./helpers/plain-output.js";
import { Command, Option } from "commander";
import { basename, resolve } from "node:path";
import color from "picocolors";

import { createVitNode } from "./create/create-vitnode.js";
import { OFFICIAL_PLUGIN_IDS } from "./create/official-plugins.js";
import { otherOptions, quickstartText } from "./create/quickstart.js";
import {
  parseColor,
  parseDatabaseUrl,
  parseList,
  parsePort,
  parseSetupFile,
  parseText,
  parseTimeZone,
} from "./helpers/flags.js";
import { packageJson } from "./helpers/get-package-json.js";
import { isInteractive } from "./helpers/interactive.js";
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

const askProjectPath = async (): Promise<string> =>
  await askText({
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

const init = async () => {
  let projectPath = "";

  const program = new Command("create-vitnode-app")
    .version(packageJson.version ?? "0.1.0")
    .argument("[project-directory]")
    .usage(`${color.green("[project-directory]")} [options]`)
    .action(name => {
      projectPath = name;
    });

  program.option(
    "-y, --yes",
    "Ask nothing: every option left out takes its default. Implied without a terminal.",
  );
  program.option("--title <name>", "The site’s name.", parseText);
  program.option(
    "--description <text>",
    "What the site is about: meta description and home page intro.",
    parseText,
  );
  program.option(
    "--color <css-color>",
    'The site’s primary color, such as "#b45309".',
    parseColor,
  );
  program.option(
    "--time-zone <name>",
    'Where the site is, such as "Europe/London". Opening hours and dates go by it.',
    parseTimeZone,
  );
  program.addOption(
    new Option("--theme <name>", "What visitors see first.").choices([
      "dark",
      "light",
      "system",
    ]),
  );
  program.addOption(
    new Option("--font <kind>", "The headings' font.").choices([
      "sans",
      "serif",
    ]),
  );
  program.option(
    "--database-url <url>",
    "PostgreSQL connection string, written to .env (default: POSTGRES_URL or DATABASE_URL of the shell).",
    parseDatabaseUrl,
  );
  program.option(
    "--setup <file>",
    "Fill the site from this file (accounts, moderators, content). The database has to be running.",
    parseSetupFile,
  );
  program.option(
    "--port <number>",
    "The port the app listens on, written to .env.",
    parsePort,
  );
  program.option(
    "--plugins <plugins...>",
    `Install first-party plugins in the new app (choices: ${OFFICIAL_PLUGIN_IDS.join(", ")}).`,
    parseList(OFFICIAL_PLUGIN_IDS),
  );
  program.option("--no-plugins", "Create the app without additional plugins.");
  program.addOption(
    new Option(
      "--mode <mode>",
      "What type of app do you want to create? (default: singleApp)",
    ).choices(["singleApp", "apiMonorepo", "onlyApi"]),
  );
  program.addOption(
    new Option(
      "--deploy <target>",
      "What the app runs on: node (default), bun, or cloudflare (Single App only).",
    ).choices(["node", "bun", "cloudflare"]),
  );
  program.addOption(
    new Option(
      "--package-manager <package-manager>",
      "The package manager to use (default: the one that runs this command)",
    ).choices(["npm", "pnpm", "bun"]),
  );
  program.option("--monorepo", "Create project with monorepo structure.");
  program.option("--no-monorepo", "Create one app without a workspace.");
  program.option("--oxlint", "Initialize with Oxlint & Oxfmt config.");
  program.option("--no-oxlint", "Leave out Oxlint & Oxfmt.");
  program.option("--docker", "Initialize with Docker support.");
  program.option("--no-docker", "Leave out the Docker files.");
  program.option("--git", "Create a git repository with a first commit.");
  program.option("--no-git", "Don’t create a git repository.");
  program.option(
    "--no-check",
    "Don’t run vitnode check after --setup. Without a terminal it runs at the end.",
  );
  program.option("--install", "Install the dependencies.");
  program.option("--no-install", "Don’t install the dependencies.");
  program.addOption(
    new Option("--skip-install", "Same as --no-install.").hideHelp(),
  );
  program.addOption(new Option("--skip-git", "Same as --no-git.").hideHelp());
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

  // `--help`, or a bare command: without a terminal nobody can answer a prompt.
  const args = process.argv.slice(2);
  const forAgents = !process.stdout.isTTY;
  const bare = args.length === 0 && !isInteractive({});
  if (forAgents && (bare || args.includes("--help") || args.includes("-h"))) {
    const text = `${await quickstartText()}\n${otherOptions(program)}\n`;
    program.configureHelp({ formatHelp: () => text });
  }
  if (bare) program.help();

  program.parse(process.argv);

  const opts = program.opts();
  const interactive = isInteractive(opts);
  if (opts.plugin) {
    await createPlugin({ projectPath, program });

    return;
  }

  if (!projectPath) {
    projectPath = interactive ? await askProjectPath() : DEFAULT_PROJECT_NAME;
  }

  const { appName, root } = await validationProject(
    projectPath,
    interactive,
    opts.setup as string | undefined,
  );
  // The folder is checked before the questions are asked.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const options = await createQuestionsCli(program, interactive);
  await createVitNode({
    appName,
    root,
    ...options,
  });
};

await init();
