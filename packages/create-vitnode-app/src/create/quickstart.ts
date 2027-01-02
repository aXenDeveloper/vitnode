import type { Command } from "commander";

import { fileURLToPath } from "node:url";

import { packageJson } from "../helpers/get-package-json.js";
import { guideText } from "./agents-md.js";
import { OFFICIAL_PLUGIN_IDS } from "./official-plugins.js";

const SHOWN_OPTIONS = new Set([
  "--color",
  "--database-url",
  "--description",
  "--font",
  "--plugins",
  "--port",
  "--setup",
  "--theme",
  "--time-zone",
  "--title",
  "--version",
  "--yes",
]);

/**
 * What a coding agent reads before there is an app: how to create one in one
 * command, then the guide that `AGENTS.md` repeats in the app.
 */
export const quickstartText = async (
  template = fileURLToPath(
    new URL("../../../copy-of-vitnode-app", import.meta.url),
  ),
): Promise<string> => {
  const tag = packageJson.version?.includes("canary") ? "@canary" : "";
  const guide = await guideText(template, {
    deploy: "node",
    mode: "singleApp",
    oxlint: false,
    packageManager: "bun",
    plugins: [...OFFICIAL_PLUGIN_IDS],
    skills: [],
  });

  return `# VitNode quickstart for coding agents

It is complete: nothing in node_modules is needed. A new app has accounts, roles, moderators, an admin panel, search and notifications. Plugins: ${OFFICIAL_PLUGIN_IDS.map(id => `\`${id}\` at /${id}`).join(", ")}.

A whole site is one command:

\`\`\`sh
cat > site.yaml <<'EOF'
... # below
EOF
# and src/features/<name>/server.ts, if the site needs more than that
bun create vitnode-app${tag} . --title "Spoke & Chain" --description "A bike workshop by the canal" --color "#0f766e" --font serif --theme light --time-zone Europe/Dublin --plugins blog,forum --database-url postgresql://user:password@localhost:5432/db --port 3000 --setup site.yaml
\`\`\`

It installs, writes \`.env\` and a \`start.sh\` that builds, migrates and serves the app and never deletes data, fills the site, and runs the check at the end of this page. Without --plugins there are none. Look at the picture it saves, and you are done.

${guide}
`;
};

/**
 * The options the quickstart does not show, without their descriptions: the
 * whole text has to stay below the 10,000 characters at which coding agents cut
 * the output of a command.
 */
export const otherOptions = (program: Command): string => {
  const names = new Set(program.options.map(({ long }) => long));
  const flags = program.options
    .filter(
      ({ hidden, long = "" }) =>
        !hidden &&
        !SHOWN_OPTIONS.has(long) &&
        // `--git` says enough about `--no-git`.
        !(long.startsWith("--no-") && names.has(long.replace("--no-", "--"))),
    )
    .map(({ argChoices, flags: text }) =>
      argChoices ? `${text.split(" <")[0]} ${argChoices.join("|")}` : text,
    );

  return `Other options: ${flags.map(text => `\`${text}\``).join(", ")}.`;
};
