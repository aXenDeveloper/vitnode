import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { SkillProject } from "../../../../create-vitnode-app/src/skills/project";
import type { ProjectInspection } from "../project/context";

import { readSkillCatalog } from "../../../../create-vitnode-app/src/skills/catalog";
import { tagOf } from "../../../../create-vitnode-app/src/skills/project";

// The one place the CLI takes the skills from. `create-vitnode-app` owns them;
// the build bundles this code and copies the templates next to the binary, so
// the published package never reaches for the scaffolder.
export {
  applicableSkills,
  missingRequirements,
  renderSkills,
} from "../../../../create-vitnode-app/src/skills/catalog";
export type {
  SkillCatalog,
  SkillDefinition,
} from "../../../../create-vitnode-app/src/skills/catalog";
export {
  findIndexBlock,
  renderIndexBlock,
  withIndexBlock,
} from "../../../../create-vitnode-app/src/skills/index-block";
export {
  digestOf,
  serializeLock,
  SKILLS_LOCK_PATH,
  SKILLS_LOCK_VERSION,
} from "../../../../create-vitnode-app/src/skills/lock";
export type { SkillsLock } from "../../../../create-vitnode-app/src/skills/lock";
export {
  SKILL_FOLDERS,
  SKILL_TARGETS,
} from "../../../../create-vitnode-app/src/skills/project";
export type {
  SkillProject,
  SkillTarget,
} from "../../../../create-vitnode-app/src/skills/project";

/** `dist/scripts/skills` in the published package. */
const SHIPPED = new URL("./skills/", import.meta.url);
/** This file runs from source in the CLI's own tests. */
const SOURCE = new URL(
  "../../../../create-vitnode-app/copy-of-vitnode-app/agents/skills/",
  import.meta.url,
);

export const loadSkillCatalog = () => {
  const shipped = fileURLToPath(new URL("catalog.json", SHIPPED));

  return readSkillCatalog(
    fileURLToPath(existsSync(shipped) ? SHIPPED : SOURCE),
  );
};

/** The project as the skills see it, from what `vitnode context` found. */
export const skillProjectOf = (
  { context }: ProjectInspection,
  version: string,
): SkillProject => {
  const rootApp = context.apps.find(({ path }) => path === ".");

  return {
    deployTarget: context.deployTarget,
    mode: context.mode,
    packageManager: context.packageManager,
    paths: {
      api: context.paths.api,
      database: context.paths.database,
      web: context.paths.web,
    },
    plugins: context.plugins
      .filter(
        ({ official, registered }) =>
          official &&
          [registered.api, registered.web].some(
            registration => registration === "registered",
          ),
      )
      .map(({ id }) => id)
      .sort(),
    scripts: [...context.rootScripts, ...(rootApp?.scripts ?? [])].sort(),
    tag: tagOf(version),
    workspace: context.workspace,
  };
};
