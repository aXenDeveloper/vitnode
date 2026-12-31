import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type { CreateCliReturn } from "../questions.js";
import type { SkillProject } from "../skills/project.js";

import { packageJson } from "../helpers/get-package-json.js";
import {
  applicableSkills,
  readSkillCatalog,
  renderSkills,
} from "../skills/catalog.js";
import { renderIndexBlock } from "../skills/index-block.js";
import {
  digestOf,
  serializeLock,
  SKILLS_LOCK_PATH,
  SKILLS_LOCK_VERSION,
} from "../skills/lock.js";
import { tagOf } from "../skills/project.js";
import { OFFICIAL_PLUGINS } from "./official-plugins.js";

type Options = Pick<
  CreateCliReturn,
  "deploy" | "mode" | "monorepo" | "packageManager" | "plugins" | "skills"
>;

/** The new project, from the answers that made it. */
export const skillProjectOf = (
  { deploy, mode, monorepo, packageManager, plugins }: Options,
  scripts: readonly string[],
  version: string,
): SkillProject => {
  const workspace = monorepo === true || mode === "apiMonorepo";
  const web = mode === "onlyApi" ? null : workspace ? "apps/web" : ".";
  const api = mode === "singleApp" ? web : workspace ? "apps/api" : ".";

  return {
    deployTarget: deploy,
    mode,
    packageManager:
      packageManager === "bun" || packageManager === "npm"
        ? packageManager
        : "pnpm",
    paths: { api, database: api, web },
    plugins: plugins.map(id => OFFICIAL_PLUGINS[id].packageName).sort(),
    scripts: [...scripts].sort(),
    tag: tagOf(version),
    workspace,
  };
};

/**
 * Writes the skills that fit the project, for the chosen agents, and the lock
 * file `vitnode skills` updates them with. Runs after the project's
 * `package.json` and `AGENTS.md` are written: it reads the first one's scripts
 * and fills in the second one's index.
 */
export const createSkills = async ({
  root,
  templatePath,
  ...options
}: Options & { root: string; templatePath: string }): Promise<void> => {
  const agentsPath = join(root, "AGENTS.md");
  const agents = await readFile(agentsPath, "utf-8");
  if (options.skills.length === 0) {
    await writeFile(agentsPath, agents.replace("{{SKILLS}}\n\n", ""));

    return;
  }

  const manifestPath = join(root, "package.json");
  const { scripts = {} } = (
    existsSync(manifestPath)
      ? JSON.parse(await readFile(manifestPath, "utf-8"))
      : {}
  ) as { scripts?: Record<string, string> };
  const version = packageJson.version ?? "";
  const project = skillProjectOf(options, Object.keys(scripts), version);
  const catalog = readSkillCatalog(join(templatePath, "agents", "skills"));
  const names = applicableSkills(catalog, project).map(({ name }) => name);
  const files = renderSkills(catalog, project, names, options.skills);
  const block = renderIndexBlock(catalog, project, names, options.skills);

  await writeFile(agentsPath, agents.replace("{{SKILLS}}", block));
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  for (const { content, path } of files) write(path, content);
  write(
    SKILLS_LOCK_PATH,
    serializeLock({
      catalogVersion: catalog.version,
      files: Object.fromEntries(
        files.map(({ content, path }) => [path, digestOf(content)]),
      ),
      instructions: { digest: digestOf(block), path: "AGENTS.md" },
      lockVersion: SKILLS_LOCK_VERSION,
      skills: names,
      source: version,
      targets: [...options.skills],
    }),
  );
};
