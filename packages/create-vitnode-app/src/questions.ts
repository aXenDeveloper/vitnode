import type { Command } from "commander";

import color from "picocolors";

import type { OfficialPluginId } from "./create/official-plugins.js";
import type { SkillTarget } from "./skills/project.js";

import {
  OFFICIAL_PLUGIN_IDS,
  OFFICIAL_PLUGINS,
} from "./create/official-plugins.js";
import { gitOption, installOption } from "./helpers/flags.js";
import {
  getAvailablePackageManagers,
  invokingPackageManager,
} from "./helpers/get-available-package-managers.js";
import { askConfirm, askMultiselect, askSelect } from "./helpers/prompts.js";
import { SKILL_TARGETS } from "./skills/project.js";

/** What the app runs on in production. */
export type DeployTarget = "bun" | "cloudflare" | "node";

export interface CreateCliReturn {
  /** `false` leaves out the `vitnode check` that ends a run with `--setup`. */
  check?: boolean;
  /** The site's primary color, any CSS color. Without it the default theme stays. */
  color?: string;
  /** PostgreSQL connection string written to `.env`. */
  databaseUrl?: string;
  /**
   * `node`: any Node.js host (a server, Docker, Vercel). `bun`: dev, build and
   * production on Bun - TanStack Start with Nitro's `bun` preset, the Hono API
   * on `Bun.serve`. `cloudflare`: one Cloudflare Worker with a Durable Object
   * hub for WebSockets, Single App only.
   */
  deploy: DeployTarget;
  /** What the site is about: meta description and home page intro. */
  description?: string;
  docker?: boolean;
  /** The headings' font. */
  font?: "sans" | "serif";
  git: boolean;
  install: boolean;
  mode: "apiMonorepo" | "onlyApi" | "singleApp";
  monorepo?: boolean;
  oxlint: boolean;
  packageManager: string;
  /** First-party plugins installed and registered in the new app. */
  plugins: OfficialPluginId[];
  /** The port the app (or a standalone API) listens on. */
  port?: number;
  /** A `vitnode setup` file to fill the new site from, as an absolute path. */
  setup?: string;
  /** Coding agents that get the project skills. Empty with `--no-skills`. */
  skills: SkillTarget[];
  /** The theme visitors start with. `system` when left out. */
  theme?: "dark" | "light" | "system";
  /** The IANA time zone dates go by. `UTC` when left out. */
  timeZone?: string;
  /** The site's name. Defaults to one made from the folder name. */
  title?: string;
}

/**
 * The answers nobody is there to give: what makes a working app with the
 * fewest parts. Docker, a workspace and a linter are opt-in.
 */
const defaultAnswers = async (): Promise<
  Required<
    Pick<
      CreateCliReturn,
      "deploy" | "docker" | "mode" | "monorepo" | "oxlint" | "packageManager"
    >
  >
> => {
  let packageManager = invokingPackageManager();
  if (packageManager === undefined) {
    const available = await getAvailablePackageManagers();
    packageManager = available.bun ? "bun" : available.pnpm ? "pnpm" : "npm";
  }

  return {
    deploy: "node",
    docker: false,
    mode: "singleApp",
    monorepo: false,
    oxlint: false,
    packageManager,
  };
};

const assertDeployFitsMode = ({
  deploy,
  mode,
}: Partial<Pick<CreateCliReturn, "deploy" | "mode">>) => {
  if (deploy === "cloudflare" && mode !== undefined && mode !== "singleApp") {
    console.error(
      'Cloudflare Workers deployment is only available for the Single App mode. Use "--mode singleApp", or "--deploy node" or "--deploy bun".',
    );
    process.exit(1);
  }
};

export const createQuestionsCli = async (
  program: Command,
  interactive = true,
): Promise<CreateCliReturn> => {
  const optionsFromProgram = program.opts();
  const git = gitOption(optionsFromProgram);
  const install = installOption(optionsFromProgram);
  // `--plugins blog forum`, `--no-plugins` → `false`, neither → ask.
  const pluginsOption: false | OfficialPluginId[] | undefined =
    optionsFromProgram.plugins;
  const skillsTarget: "both" | SkillTarget = optionsFromProgram.skillsTarget;
  const options: CreateCliReturn = {
    check: optionsFromProgram.check,
    color: optionsFromProgram.color,
    databaseUrl: optionsFromProgram.databaseUrl,
    description: optionsFromProgram.description,
    font: optionsFromProgram.font,
    port: optionsFromProgram.port,
    setup: optionsFromProgram.setup,
    theme: optionsFromProgram.theme,
    timeZone: optionsFromProgram.timeZone,
    title: optionsFromProgram.title,
    packageManager: optionsFromProgram.packageManager,
    oxlint: optionsFromProgram.oxlint,
    git: git ?? true,
    install: install ?? true,
    docker: optionsFromProgram.docker,
    mode: optionsFromProgram.mode,
    monorepo: optionsFromProgram.monorepo,
    deploy: optionsFromProgram.deploy,
    plugins: Array.isArray(pluginsOption) ? pluginsOption : [],
    // Never a question: they are plain files, and a flag leaves them out.
    skills:
      optionsFromProgram.skills === false
        ? []
        : SKILL_TARGETS.filter(target =>
            ["both", target].includes(skillsTarget),
          ),
  };

  assertDeployFitsMode(options);

  if (!interactive) {
    const defaults = await defaultAnswers();

    return {
      ...options,
      deploy: options.deploy ?? defaults.deploy,
      docker: options.docker ?? defaults.docker,
      mode: options.mode ?? defaults.mode,
      monorepo: options.monorepo ?? defaults.monorepo,
      oxlint: options.oxlint ?? defaults.oxlint,
      packageManager: options.packageManager ?? defaults.packageManager,
    };
  }

  if (!optionsFromProgram.packageManager) {
    const availablePackageManagers = await getAvailablePackageManagers();
    options.packageManager = await askSelect({
      message: `Which ${color.blue("package manager")} do you want to use?`,
      options: [
        {
          label: `bun${availablePackageManagers.bun ? `@${availablePackageManagers.bun}` : ""}`,
          value: "bun",
          disabled: !availablePackageManagers.bun,
        },
        {
          label: `pnpm${availablePackageManagers.pnpm ? `@${availablePackageManagers.pnpm}` : ""}`,
          value: "pnpm",
          disabled: !availablePackageManagers.pnpm,
        },
        {
          label: `npm${availablePackageManagers.npm ? `@${availablePackageManagers.npm}` : ""}`,
          value: "npm",
          disabled: !availablePackageManagers.npm,
        },
      ],
    });
  }

  if (optionsFromProgram.mode === undefined) {
    options.mode = await askSelect<CreateCliReturn["mode"]>({
      message: `What type of ${color.blue("app")} do you want to create?`,
      options: [
        {
          label: `Single App - ${color.blue("TanStack Start")} & ${color.blue("Hono.js")}`,
          hint: "One app: a TanStack Start frontend with the Hono API mounted inside it at /api.",
          value: "singleApp",
        },
        {
          label: `Monorepo App - ${color.blue("TanStack Start")} & ${color.blue("Hono.js")}`,
          hint: "Two apps: a TanStack Start frontend and a Hono API served separately.",
          value: "apiMonorepo",
        },
        {
          label: `Only API - ${color.blue("Hono.js")}`,
          hint: "Just the Hono API, with no frontend app.",
          value: "onlyApi",
        },
      ],
      initialValue: "singleApp",
    });
  }

  if (
    optionsFromProgram.monorepo === undefined &&
    options.mode !== "apiMonorepo"
  ) {
    options.monorepo = await askConfirm({
      message: `Would you like to use ${color.blue("TurboRepo")} to manage a monorepo? ${color.red("(needed to develop plugins)")}`,
      initialValue: false,
    });
  }

  assertDeployFitsMode(options);
  if (options.deploy === undefined) {
    const { bun } = await getAvailablePackageManagers();
    options.deploy = await askSelect<DeployTarget>({
      message: `Where do you want to ${color.blue("deploy")}?`,
      options: [
        {
          label: `Node.js - ${color.blue("a server, Docker or Vercel")}`,
          hint: "Runs as a Node.js process. WebSockets through Nitro; several instances share them over Redis.",
          value: "node",
        },
        {
          label: `Bun - ${color.blue("dev, build and production on Bun")}`,
          hint: bun
            ? "TanStack Start built with Nitro's bun preset and the Hono API on Bun.serve. Bun must be installed wherever the app runs."
            : "Install Bun (bun.sh) to choose this.",
          value: "bun",
          disabled: !bun,
        },
        ...(options.mode === "singleApp"
          ? [
              {
                label: `Cloudflare Workers - ${color.blue("one Worker + a Durable Object")}`,
                hint: "Builds one Worker with a Durable Object hub for WebSockets. Needs a PostgreSQL database reachable from Cloudflare and a Workers Paid plan.",
                value: "cloudflare" as const,
              },
            ]
          : []),
      ],
      initialValue: options.packageManager === "bun" && bun ? "bun" : "node",
    });
  }

  if (pluginsOption === undefined) {
    options.plugins = await askMultiselect<OfficialPluginId>({
      message: `Which additional ${color.blue("plugins")} do you want to install?`,
      options: OFFICIAL_PLUGIN_IDS.map(id => ({
        label: OFFICIAL_PLUGINS[id].label,
        hint: OFFICIAL_PLUGINS[id].hint,
        value: id,
      })),
      required: false,
    });
  }

  if (optionsFromProgram.oxlint === undefined) {
    options.oxlint = await askConfirm({
      message: `Would you like to use ${color.blue("Oxlint & Oxfmt")}?`,
    });
  }

  if (optionsFromProgram.docker === undefined) {
    options.docker = await askConfirm({
      message: `Would you like to use ${color.blue("Docker")}? (PostgreSQL and Redis for development, and a production image)`,
    });
  }

  if (git === undefined) {
    options.git = await askConfirm({
      message: `Would you like to create a ${color.blue("Git repository")}?`,
      initialValue: true,
    });
  }

  if (install === undefined) {
    options.install = await askConfirm({
      message: `Would you like to ${color.blue("install the dependencies")}?`,
    });
  }

  return options;
};
