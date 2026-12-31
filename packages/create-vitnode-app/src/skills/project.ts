/**
 * What a skill is written for. `create-vitnode-app` knows it from the answers
 * it was given, `vitnode skills` reads it from an existing project's files.
 * The same project gives the same value either way, so a skill rendered by one
 * is unchanged for the other.
 */
export interface SkillProject {
  deployTarget: "bun" | "cloudflare" | "node" | null;
  mode: "apiMonorepo" | "onlyApi" | "singleApp" | null;
  packageManager: "bun" | "npm" | "pnpm" | "yarn" | null;
  /** Folders relative to the project root, `.` for the root itself. */
  paths: { api: null | string; database: null | string; web: null | string };
  /** Registered `@vitnode/*` plugins, sorted. */
  plugins: readonly string[];
  /** Scripts of the project root's `package.json`. */
  scripts: readonly string[];
  /** The npm tag to create plugins with: `@canary` on canary releases. */
  tag: "" | "@canary";
  workspace: boolean;
}

/** A coding agent's own folder for project skills. */
export type SkillTarget = "agents" | "claude";

export const SKILL_TARGETS = ["agents", "claude"] as const;

export const SKILL_FOLDERS: Record<SkillTarget, string> = {
  agents: ".agents/skills",
  claude: ".claude/skills",
};

/** The npm tag of the release channel `version` belongs to. */
export const tagOf = (version: string): "" | "@canary" =>
  version.includes("-canary.") ? "@canary" : "";

const COMMANDS = {
  bun: {
    exec: "bunx",
    frozen: "bun install --frozen-lockfile",
    install: "bun install",
    plugin: "bun create vitnode-app{{TAG}} <name> --plugin",
    run: "bun run",
    vitnode: "bun run vitnode",
  },
  npm: {
    exec: "npx",
    frozen: "npm ci",
    install: "npm install",
    plugin: "npm create vitnode-app{{TAG}} <name> -- --plugin",
    run: "npm run",
    vitnode: "npx vitnode",
  },
  pnpm: {
    exec: "pnpm exec",
    frozen: "pnpm install --frozen-lockfile",
    install: "pnpm install",
    plugin: "pnpm create vitnode-app{{TAG}} <name> --plugin",
    run: "pnpm",
    vitnode: "pnpm vitnode",
  },
  yarn: {
    exec: "yarn",
    frozen: "yarn install --immutable",
    install: "yarn install",
    plugin: "npx create-vitnode-app{{TAG}} <name> --plugin",
    run: "yarn",
    vitnode: "yarn vitnode",
  },
} as const;

/** Placeholders of the templates: `{{VITNODE}}`, `{{APP}}`... */
export const skillVariables = (
  project: SkillProject,
): Record<string, string> => {
  const commands = COMMANDS[project.packageManager ?? "npm"];
  const place = (path: null | string) =>
    path === null || path === "." ? "the project root" : `\`${path}\``;
  const { api, database, web } = project.paths;

  return {
    API: place(api),
    APP: place(database ?? api ?? web),
    CREATE_PLUGIN: commands.plugin.replace("{{TAG}}", project.tag),
    DATABASE: place(database),
    EXEC: commands.exec,
    FROZEN_INSTALL: commands.frozen,
    INSTALL: commands.install,
    PLUGINS:
      project.plugins.length === 0
        ? "none"
        : project.plugins.map(id => `\`${id}\``).join(", "),
    RUN: commands.run,
    VITNODE: commands.vitnode,
    WEB: place(web),
  };
};

/** What `{{#if ...}}` blocks and a skill's `requires` can ask about. */
export const skillFacts = ({
  deployTarget,
  mode,
  packageManager,
  paths,
  plugins,
  scripts,
  workspace,
}: SkillProject): ReadonlySet<string> =>
  new Set([
    ...(paths.web === null ? [] : ["web"]),
    ...(paths.database === null ? [] : ["database"]),
    ...(workspace ? ["workspace"] : []),
    ...(mode === "apiMonorepo" ? ["split"] : []),
    ...(plugins.length === 0 ? [] : ["plugins"]),
    ...(deployTarget === null ? [] : [`deploy:${deployTarget}`]),
    ...(packageManager === null ? [] : [`pm:${packageManager}`]),
    ...scripts.map(name => `script:${name}`),
  ]);

/** The facts that exist at all, so a typo in a template is an error. */
export const isKnownFact = (fact: string): boolean =>
  /^(web|database|workspace|split|plugins|deploy:(bun|cloudflare|node)|pm:(bun|npm|pnpm|yarn)|script:[a-z0-9:-]+)$/.test(
    fact,
  );
