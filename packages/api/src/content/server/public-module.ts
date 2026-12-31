import type { BuildModuleReturn } from "../../lib/module";
import type { ContentContainerFollowRoutesOf } from "../containers/server/public-routes";
import type { AnyContentContainerDefinition } from "../containers/types";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type {
  ContentCloseRoutesOf,
  ContentFollowRoutesOf,
} from "./public-routes";

import { buildModule } from "../../lib/module";
import { buildContentContainerPublicRoutes } from "../containers/server/public-routes";
import { buildContentPublicRoutes } from "./public-routes";

/**
 * Every generated public route of one content type, including the follow
 * routes only when it has `follow: true` and the close routes only when it has
 * `close: true`.
 */
export type ContentPublicRoutes<
  P extends string,
  TDefinition extends AnyContentTypeDefinition,
> = (
  | ContentCloseRoutesOf<TDefinition, P>[number]
  | ContentFollowRoutesOf<TDefinition, P>[number]
  | ReturnType<typeof buildContentPublicRoutes<TDefinition, P>>[number]
)[];

export type ContentPublicModuleOf<P extends string, Model> = Model extends {
  definition: infer TDefinition extends AnyContentTypeDefinition;
}
  ? TDefinition extends {
      publicApi: { enabled: true; path: infer Path extends string };
    }
    ? BuildModuleReturn<P, Path, ContentPublicRoutes<P, TDefinition>>
    : never
  : never;

/**
 * Every generated public route of one container collection, including the
 * follow routes only when it has `follow: true`.
 */
export type ContentContainerPublicRoutes<
  P extends string,
  TDefinition extends AnyContentContainerDefinition,
> = (
  | ContentContainerFollowRoutesOf<TDefinition, P>[number]
  | ReturnType<typeof buildContentContainerPublicRoutes<TDefinition, P>>[number]
)[];

export type ContentContainerPublicModuleOf<
  P extends string,
  TDefinition,
> = TDefinition extends AnyContentContainerDefinition
  ? TDefinition extends {
      publicApi: { enabled: true; path: infer Path extends string };
    }
    ? BuildModuleReturn<P, Path, ContentContainerPublicRoutes<P, TDefinition>>
    : never
  : never;

export type ContentPublicModule<
  P extends string,
  Models extends readonly AnyContentModel[],
  Containers extends readonly AnyContentContainerDefinition[] = readonly [],
> = BuildModuleReturn<
  P,
  "content",
  [],
  (
    | ContentContainerPublicModuleOf<P, Containers[number]>
    | ContentPublicModuleOf<P, Models[number]>
  )[]
>;

/**
 * The generated public module, named `content`, with one sub-module per
 * content type (or container) that has `publicApi`, at its `publicApi.path`.
 * Prefer the plugin-bound version from `bindContentPlugin()`.
 *
 * The return type carries every generated route, which is what lets
 * `fetcher({ module: "content/blog", path: "/{slug}" })` infer its response.
 */
export const buildContentPublicModule = <
  const P extends string,
  const Models extends readonly AnyContentModel[],
  const Containers extends readonly AnyContentContainerDefinition[] =
    readonly [],
>({
  containers = [] as unknown as Containers,
  contentTypes,
  pluginId,
}: {
  containers?: Containers;
  contentTypes: Models;
  pluginId: P;
}): ContentPublicModule<NoInfer<P>, Models, Containers> => {
  const modules = contentTypes
    .filter(model => model.definition.publicApi.enabled)
    .map(model =>
      buildModule({
        pluginId,
        name: model.definition.publicApi.path,
        routes: buildContentPublicRoutes(model, { pluginId }),
      }),
    );
  const containerModules = containers
    .filter(definition => definition.publicApi.enabled)
    .map(definition =>
      buildModule({
        pluginId,
        name: definition.publicApi.path,
        routes: buildContentContainerPublicRoutes(definition, { pluginId }),
      }),
    );

  return buildModule({
    pluginId,
    name: "content",
    routes: [],
    modules: [...modules, ...containerModules],
    contentContainers: [...containers],
    // Not `contentTypes`: the admin module registers those, and
    // `validateContentTypes` rejects an id it sees twice.
    publicContentTypes: contentTypes.map(model => model.definition),
  }) as ContentPublicModule<NoInfer<P>, Models, Containers>;
};
