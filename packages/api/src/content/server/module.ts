import type { BuildModuleReturn } from "../../lib/module";
import type { AnyContentContainerDefinition } from "../containers/types";
import type { AnyContentModel } from "./model";

import { buildModule } from "../../lib/module";
import { buildContentContainerAdminRoutes } from "../containers/server/admin-routes";
import { buildContentRoutes } from "./routes";
import {
  createContentLocalizedSearchIndexer,
  createContentSearchIndexer,
} from "./search-indexer";
import { assertContentReferences } from "./table";

/**
 * The generated AdminCP module, named `content`. Prefer the plugin-bound
 * version from `bindContentPlugin()`.
 *
 * Resolves every relation's foreign key while building, so a reference whose
 * target column is missing or has the wrong key type fails at boot rather than
 * at the first query.
 */
export const buildContentAdminModule = <P extends string>({
  containers = [],
  contentTypes,
  pluginId,
}: {
  containers?: AnyContentContainerDefinition[];
  contentTypes: AnyContentModel[];
  pluginId: P;
}): BuildModuleReturn<NoInfer<P>, "content"> => {
  const modules = contentTypes.map(model => {
    // Every `src/database/*.ts` has loaded by now, so this is the first safe
    // moment to check each relation's target table.
    assertContentReferences(model.table);

    return buildModule({
      pluginId,
      name: model.definition.permissionModule,
      routes: buildContentRoutes(model, { pluginId }),
    });
  });

  const containerModules = containers.map(definition =>
    buildModule({
      pluginId,
      name: definition.admin.permissionModule,
      routes: buildContentContainerAdminRoutes(definition, { pluginId }),
    }),
  );

  return buildModule({
    pluginId,
    name: "content",
    routes: [],
    modules: [...modules, ...containerModules],
    contentContainers: containers,
    contentTypes: contentTypes.map(model => model.definition),
    // The models, not just the definitions: the scheduled-publication task
    // needs the table and the editorial service from a content type id.
    contentModels: contentTypes,
    // The plugin id travels with the indexer, so a rebuild in the core cron
    // request still stores the owning plugin on every document.
    searchIndexers: contentTypes
      .filter(model => model.definition.search.enabled)
      // A localized content type has a document per published translation, so
      // its rebuild pages by keyset over `(itemId, languageId)`, not by offset
      // over `id`.
      .map(model =>
        model.definition.localization.enabled
          ? createContentLocalizedSearchIndexer(model, { pluginId })
          : createContentSearchIndexer(model, { pluginId }),
      ),
  });
};
