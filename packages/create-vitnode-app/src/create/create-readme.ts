import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

import { SKILL_FOLDERS } from "../skills/project.js";
import { commandsFor } from "./package-manager-commands.js";

/** Writes `README.md`, with commands of the chosen package manager. */
export const createReadme = async ({
  root,
  templatePath,
  deploy,
  docker,
  mode,
  packageManager,
  skills,
  title,
  description,
}: Pick<
  CreateCliReturn,
  "deploy" | "docker" | "mode" | "packageManager" | "skills"
> & {
  description: string;
  root: string;
  templatePath: string;
  title: string;
}) => {
  const { run, vitnode } = commandsFor(packageManager);
  const template = await readFile(join(templatePath, "README.md"), "utf-8");
  let readmeContent = template
    .replaceAll(/pnpm i\b/g, `${packageManager} i`)
    .replaceAll("pnpm vitnode", vitnode)
    .replaceAll("pnpm", run);

  let startUrlsText = "[http://localhost:3000](http://localhost:3000)";
  if (mode === "onlyApi") {
    startUrlsText = "[http://localhost:8000](http://localhost:8000)";
  } else if (mode === "apiMonorepo") {
    startUrlsText =
      "[http://localhost:3000](http://localhost:3000) for the Web app and [http://localhost:8000](http://localhost:8000) for the API";
  }

  readmeContent = readmeContent
    .replace("{{START_URLS}}", startUrlsText)
    .replace("{{TITLE}}", () => title)
    .replace("{{DESCRIPTION}}", () => description)
    .replace(
      "{{SKILLS}}",
      skills.length === 0
        ? ""
        : `
It can also follow the project skills in ${skills
            .map(target => `\`${SKILL_FOLDERS[target]}/\``)
            .join(
              " and ",
            )}: step-by-step guides for upgrades, debugging, migrations and more. See [Project skills](https://vitnode.com/docs/dev/project-skills).
`,
    );
  if (deploy === "cloudflare") {
    readmeContent += `
## Deploy to Cloudflare Workers

\`${run} dev\` runs the app on Node for development. To run the real Worker,
with WebSockets served by the \`VitNodeRealtimeHub\` Durable Object, copy
\`.dev.vars.example\` to \`.dev.vars\`, then:

\`\`\`bash
${run} build
${run} preview
\`\`\`

To deploy, set each secret once with
\`npx wrangler secret put POSTGRES_URL\`,
then run \`${run} check:cloudflare\` (a dry run) and
\`${run} deploy:cloudflare\`. See
[Cloudflare Workers](https://vitnode.com/docs/dev/deployments/cloud/cloudflare) in the docs.
`;
  }
  if (docker && deploy !== "cloudflare") {
    readmeContent += `
## Deploy with Docker

\`Dockerfile\` builds the production image and \`docker-compose.prod.yml\` runs
it with PostgreSQL, Redis and a one-off migration job. Put
\`POSTGRES_PASSWORD\`, \`REDIS_PASSWORD\`, \`VITNODE_WEB_URL\` and \`CRON_SECRET\`${
      mode === "singleApp" ? "" : " (and `VITNODE_API_URL`)"
    }
in \`.env.production\`, then:

\`\`\`bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
\`\`\`

The server ports listen on \`127.0.0.1\`, for a reverse proxy on the same host.
Behind it, set \`VITNODE_TRUSTED_PROXY_HOPS=1\` in \`.env.production\`.

See [Docker](https://vitnode.com/docs/dev/deployments/docker) in the docs.
`;
  }
  await writeFile(join(root, "README.md"), readmeContent);
};
