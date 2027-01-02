import type { Ui } from "./ui/ui";

import { padEnd } from "./ui/colors";

export const CLI_DESCRIPTION =
  "Build apps and plugins with your AI coding agent.";

/**
 * The public commands, in the order root help lists them.
 *
 * One list for both the parser's descriptions and the help screen, so the two
 * cannot describe different CLIs.
 */
export const PUBLIC_COMMANDS = [
  { description: "Start the development environment", name: "dev" },
  { description: "Build for production", name: "build" },
  { description: "Start the production server", name: "start" },
  {
    description:
      "Start the app, open it in a browser, try what it does, report what is broken",
    name: "check [paths...]",
  },
  {
    description:
      "Fill the site from a file: administrator, members, roles, content",
    name: "setup [file]",
  },
  {
    description:
      "Generate an app feature, or a plugin's modules, routes and resources",
    name: "generate <kind>",
  },
  { description: "List plugins", name: "plugin list" },
  { description: "Validate plugins", name: "plugin validate" },
  { description: "Check plugins for configuration problems", name: "doctor" },
  { description: "Show what this project is made of", name: "context" },
  {
    description: "Show what plugins register: routes, jobs or events",
    name: "inspect <what>",
  },
  {
    description: "List, install, check or update skills for coding agents",
    name: "skills <command>",
  },
  { description: "Generate a migration", name: "db generate" },
  { description: "Run pending migrations", name: "db migrate" },
  { description: "Push schema changes (development)", name: "db push" },
  { description: "Show migration status", name: "db status" },
  { description: "Manage languages and translations", name: "i18n <command>" },
  { description: "Summarize TypeScript or Vitest errors", name: "diagnostics" },
] as const;

export type PublicCommandName = (typeof PUBLIC_COMMANDS)[number]["name"];

export const describeCommand = (name: PublicCommandName): string =>
  PUBLIC_COMMANDS.find(command => command.name === name)?.description ?? "";

const EXAMPLES = [
  "vitnode dev",
  'vitnode context --feature "classified ads"',
  "vitnode build --analyze",
  "vitnode setup --example > site.yaml",
  "vitnode check",
  "vitnode g route notes/list --dry-run",
  "vitnode doctor",
  "vitnode context --json",
  "vitnode db migrate --yes",
];

/** Examples a command's own `--help` ends with. */
const COMMAND_EXAMPLES = {
  check: [
    ["vitnode check", "the whole site, and everything it does"],
    ["vitnode check /orders", "one page or feature"],
    [
      "vitnode check / --as leo /forum --as nora /admin",
      "each page as the account before it, in one picture",
    ],
  ],
} as const;

export const renderExamples = (
  command: keyof typeof COMMAND_EXAMPLES,
): string => {
  const examples = COMMAND_EXAMPLES[command];
  const width = Math.max(...examples.map(([line]) => line.length)) + 2;

  return [
    "",
    "Examples:",
    ...examples.map(([line, text]) => `  ${line.padEnd(width)}${text}`),
  ].join("\n");
};

/** `vitnode` and `vitnode --help`: short on purpose - the docs hold the rest. */
export const renderRootHelp = (ui: Ui): string => {
  const { colors, symbols } = ui;
  const width = Math.max(...PUBLIC_COMMANDS.map(({ name }) => name.length)) + 4;
  const title = (text: string) => colors.bold(text);

  return [
    "",
    `  ${colors.primary(`${symbols.brand} VitNode`)}`,
    `  ${colors.muted(CLI_DESCRIPTION)}`,
    "",
    title("Usage"),
    `  ${colors.command("vitnode <command> [options]")}`,
    "",
    title("Commands"),
    ...PUBLIC_COMMANDS.map(
      ({ description, name }) =>
        `  ${padEnd(colors.command(name), width)}${description}`,
    ),
    "",
    title("Examples"),
    ...EXAMPLES.map(example => `  ${colors.command(example)}`),
    "",
    colors.muted(
      `Run ${colors.command("vitnode <command> --help")} for a command's options.`,
    ),
    "",
  ].join("\n");
};
