import type { OFFICIAL_PLUGINS } from "./official-plugins.js";

const HOME_BLOCKS = {
  blog: "the latest articles",
  forum: "the latest topics and the forums",
} as const satisfies Record<keyof typeof OFFICIAL_PLUGINS, string>;

/**
 * What an agent needs right after the setup: only the steps that are left for
 * the options it chose, and where the rest is.
 */
export const nextSteps = ({
  checked,
  databaseUrl,
  docker,
  dockerCommand,
  envFile,
  folder,
  install,
  plugins,
  start,
  url,
  vitnode,
}: {
  /** How `vitnode check` went, when it ran, and the picture if there was a browser. */
  checked?: { ok: boolean; picture?: string };
  /** The connection string in `.env`, or `undefined` when it is the default one. */
  databaseUrl: string | undefined;
  docker?: boolean;
  dockerCommand: string;
  /** Where the settings are. */
  envFile: string;
  /** From where the command ran to the project, empty when it is the same folder. */
  folder: string;
  /** The install command, when the setup did not run it. */
  install: string | undefined;
  /** `null` when the app has no site, only an API. */
  plugins: null | readonly (keyof typeof OFFICIAL_PLUGINS)[];
  /** The command that serves the app, as Markdown code. */
  start: string;
  url: string;
  /** How the app's own CLI runs, such as `bun run vitnode`. */
  vitnode: string;
}): string => {
  const steps = [
    ...(folder === "" ? [] : [`cd ${folder}`]),
    ...(install === undefined ? [] : [install]),
    ...(databaseUrl !== undefined
      ? []
      : docker
        ? [`${dockerCommand}   # starts PostgreSQL and Redis`]
        : [
            `Set POSTGRES_URL in ${envFile} to an existing PostgreSQL database.`,
          ]),
  ];

  if (checked) {
    return [
      "",
      ...steps,
      checked.ok
        ? `${checked.picture === undefined ? "" : `Look at ${checked.picture}. `}${start} serves ${url}.`
        : `Fix what is wrong above, then run ${vitnode} check. ${start} serves ${url}.`,
      "AGENTS.md repeats the guide of --help.",
    ].join("\n");
  }

  return [
    "",
    ...(steps.length === 0
      ? []
      : ["Do first:", ...steps.map(step => `  ${step}`), ""]),
    `${start} serves ${url}.`,
    ...(plugins === null
      ? []
      : [
          `The home page is ready: ${["a hero with a sign-up button", ...plugins.map(id => HOME_BLOCKS[id])].join(", ")}.${plugins.length === 0 ? "" : ` The header links to ${[...plugins.map(id => `/${id}`), "/discover"].join(", ")}.`} See it with \`${vitnode} check\`.`,
        ]),
    "AGENTS.md is all you need to go on, no other file. It repeats what --help shows without a terminal.",
  ].join("\n");
};
