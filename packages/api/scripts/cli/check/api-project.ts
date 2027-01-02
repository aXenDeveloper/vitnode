import type { Project } from "../project/project";

import { workspacePackageDirs } from "../plugins/workspace";
import { detectProject, kindOf } from "../project/project";
import { owningWorkspace } from "../project/roots";

/**
 * The app that has the API a web app uses: the app itself, or the only one of
 * its workspace. `null` when none or several could be it.
 */
export const findApiProject = (project: Project): null | Project => {
  if (project.hasApi) return project;
  const workspace = owningWorkspace(project.root);
  if (workspace === null) return null;
  const apis = workspacePackageDirs(workspace)
    .filter(folder => ["api", "app"].includes(kindOf(folder) ?? ""))
    .map(detectProject)
    .filter(({ hasApi }) => hasApi);

  return apis.length === 1 ? apis[0] : null;
};
