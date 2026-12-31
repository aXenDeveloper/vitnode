import type {
  ContentResourceOptions,
  ContentResourceResult,
} from "./content-resource";
import type { GenerateContext } from "./generators";

import { UserError } from "../errors";
import { specifierFor, UnsupportedStructureError } from "./api-tree";
import {
  addNamedImport,
  appendToArray,
  applyEdits,
  findConstInit,
  listImports,
  parseSource,
  stringLiteral,
  topLevelNames,
  unwrap,
} from "./ast";
import { contentFeedCard, feedItem, feedPermissions } from "./content-feed";
import { contentFormPage } from "./content-form-page";
import { planLabels } from "./content-labels";
import { contentOwnerPage } from "./content-owner-page";
import { camelCase, humanize } from "./names";

const ROUTES = "src/routes.ts";
const ROUTING = "@vitnode/core/routing";

const register = (
  ctx: GenerateContext,
  routes: Map<string, string>,
  listName: null | string,
  directory: string,
) => {
  const { plan } = ctx;
  const entries = [...routes.values()].join(",\n  ");
  const original = plan.read(ROUTES);
  let source =
    original ??
    `import { definePluginRoutes, lazy, page } from "${ROUTING}";

export const routes = definePluginRoutes([]);
`;
  let parsed = parseSource(ROUTES, source);
  const unsupported = () =>
    new UnsupportedStructureError(
      `Cannot safely add the public pages to ${ROUTES}.`,
      ["Expected export const routes = definePluginRoutes([page(...)])."],
      [`Add these routes to the plugin's page list:\n${entries}`],
    );

  const names = topLevelNames(parsed.program);
  const imports = listImports(parsed.program);
  for (const name of ["definePluginRoutes", "lazy", "page"]) {
    if (names.has(name)) {
      if (
        !imports.some(
          entry =>
            entry.source === ROUTING &&
            entry.locals.some(
              item =>
                !item.isType && item.imported === name && item.local === name,
            ),
        )
      ) {
        throw unsupported();
      }
    } else {
      source = applyEdits(source, addNamedImport(parsed, ROUTING, name));
      parsed = parseSource(ROUTES, source);
    }
  }

  if (listName !== null) {
    if (names.has(listName))
      throw new UserError(`${ROUTES} already declares ${listName}.`);
    source = applyEdits(
      source,
      addNamedImport(parsed, `${directory}/list`, listName),
    );
    parsed = parseSource(ROUTES, source);
  }

  const init = findConstInit(parsed.program, "routes");
  const call = init === null ? null : unwrap(init);
  if (
    call?.type !== "CallExpression" ||
    call.callee.type !== "Identifier" ||
    call.callee.name !== "definePluginRoutes"
  )
    throw unsupported();
  const array = call.arguments[0];
  if (array?.type !== "ArrayExpression") throw unsupported();

  const pattern = (path: string) =>
    path.replace(/\/:[^/]+/g, "/:param").replace(/\/$/, "");
  const paths = new Set([...routes.keys()].map(pattern));
  for (const entry of array.elements) {
    if (entry?.type !== "CallExpression") throw unsupported();
    const arg = entry.arguments[0];
    if (!arg || arg.type === "SpreadElement") throw unsupported();
    const path = stringLiteral(arg);
    if (path === null) throw unsupported();
    if (paths.has(pattern(path))) {
      throw new UserError(`The route "${path}" already exists in ${ROUTES}.`);
    }
  }

  const next = applyEdits(source, appendToArray(source, array, entries));
  const reason = "register public content pages";
  if (original === null) plan.create(ROUTES, next, reason);
  else plan.update(ROUTES, next, reason);
};

export interface PageOptions {
  definition: string;
  definitionPath: string;
  fields: ContentResourceOptions["fields"];
  manifest: string;
  module: string;
  namespace: string;
  pages: Set<string>;
  path: string;
  title: string;
}

const listPage = (
  page: PageOptions,
  listName: string,
  search: boolean,
  sort: boolean,
  feed = false,
) => {
  const { fields, manifest, module, namespace, pages, path, title } = page;
  const create = pages.has("create");
  const mine = pages.has("mine");
  const refresh = mine && create;
  const ownerLink = mine
    ? `        <HrefLink className="underline-offset-4 hover:underline" href="${path}/owner/items">{t("pages.mine")}</HrefLink>`
    : "";
  const extras = fields.filter(
    field =>
      field.name !== title && ["text", "int", "number"].includes(field.type),
  );

  const row = `<>
            ${
              pages.has("details")
                ? `<HrefLink className="text-lg font-medium underline-offset-4 hover:underline" href={"${path}/" + encodeURIComponent(item.slug)}>{item.${title}}</HrefLink>`
                : `<h2 className="text-lg font-medium text-balance">{item.${title}}</h2>`
            }
${extras.map(({ name }) => `            {item.${name} != null && <p className="text-muted-foreground text-sm leading-relaxed">{t("fields.${name}")} · {item.${name}}</p>}`).join("\n")}
          </>`;

  return `import type { PluginRoutePageProps } from "@vitnode/core/routing";

${refresh ? 'import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";\nimport { Button } from "@vitnode/core/components/ui/button";\nimport { useState } from "react";\nimport { toast } from "sonner";' : ""}
${create ? 'import { PlusIcon } from "@phosphor-icons/react/ssr";\nimport { buttonVariants } from "@vitnode/core/components/ui/button";' : ""}
${search ? 'import { Input } from "@vitnode/core/components/ui/input";' : ""}
${sort ? 'import { NativeSelect, NativeSelectOption } from "@vitnode/core/components/ui/native-select";' : ""}
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { ContentListPagination, ContentListResults, contentListPageHead${feed ? ", useContentPermissions" : ""}${search ? ", useContentListSearchInput" : ""} } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
${create || mine || pages.has("details") ? 'import { HrefLink } from "@vitnode/core/tanstack/link";' : ""}
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
${search || sort ? 'import { useTransition } from "react";' : ""}
import { useTranslations } from "use-intl";

import { manifest } from "${manifest}";
import { ${listName} as list } from "./list";
${feed ? 'import { FeedCard } from "./feed-card";' : ""}

type Search = ReturnType<typeof list.parseSearch>;

const load = async (search: Search) => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "${module}",
    path: "/",
    args: { query: list.apiQuery(search) },
  });
  if (response.status !== 200) throw new Error("Loading ${module} failed.");

  return await response.json();
};

type Data = Awaited<ReturnType<typeof load>>;
${feed ? 'export type FeedItem = Data["edges"][number];' : ""}

export const route = defineRoute<Data, Search>({
  load: async ({ search }) => await load(search),
  head: ({ search, t }) => contentListPageHead({
    pathname: "${path}", search, title: t("${namespace}.title"),
  }),
});

const ListPage = ({ loaderData, ${search || sort ? "navigate, " : ""}search }: PluginRoutePageProps<Data, Search>) => {
  const t = useTranslations("${namespace}");
${
  refresh
    ? `  const [snapshot, setSnapshot] = useState<{ base: Data; page: Data }>();
  const [refreshing, setRefreshing] = useState(false);
  const page = snapshot?.base === loaderData ? snapshot.page : loaderData;
  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      setSnapshot({ base: loaderData, page: await load(search) });
    } catch {
      toast.error(t("pages.reload_error"));
    } finally {
      setRefreshing(false);
    }
  };`
    : ""
}
${
  search || sort
    ? `  const [pending, startTransition] = useTransition();
  const update = (patch: Partial<Search>) => {
    startTransition(async () => {
      await navigate({ resetScroll: false, search: list.withSearch(search, patch) });
    });
  };`
    : ""
}
${
  search
    ? `  const input = useContentListSearchInput({
    onCommit: q => update({ q }),
    value: search.q,
  });`
    : ""
}

${feed ? feedPermissions(module) : ""}
  return (
    <div className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <PageTitle h1={t("title")}>
${
  create
    ? `        <HrefLink className={buttonVariants()} href="${path}/create/new">
          <PlusIcon aria-hidden />{t("pages.create")}
        </HrefLink>`
    : ""
}
${ownerLink}
${
  refresh
    ? `        <Button variant="outline" disabled={refreshing} onClick={refresh}>
          <ArrowClockwiseIcon aria-hidden />{t("pages.refresh")}
        </Button>`
    : ""
}
      </PageTitle>
${
  search
    ? `      <Input
        aria-label={t("pages.search")}
        onChange={event => input.setValue(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) input.commit();
        }}
        placeholder={t("pages.search")}
        type="search"
        value={input.value}
      />`
    : ""
}
${
  sort
    ? `      <NativeSelect
        aria-label={t("pages.order")}
        onChange={event => update({ sort: list.sorts.find(key => key === event.target.value) })}
        value={search.sort ?? list.defaultSort}
      >
        {list.sorts.map(key => <NativeSelectOption key={key} value={key}>
          {t(\`pages.sort.\${key}\`)}
        </NativeSelectOption>)}
      </NativeSelect>`
    : ""
}
      <ContentListResults
        className="flex flex-col divide-y rounded-lg border"
        empty={<p>{t("pages.empty")}</p>}
        error={null}
        getKey={item => item.id}
        isError={false}
        ${search || sort ? "isFetching={pending}" : ""}
        isFiltered={list.isFiltered(search)}
        itemClassName="flex flex-col gap-2 p-4 wrap-anywhere"
        items={${refresh ? "page" : "loaderData"}.edges}
        label={t("title")}
        loading={null}
        noResults={<p>{t("pages.no_results")}</p>}
        renderItem={item => (
          ${feed ? feedItem : row}
        )}
      />
      <ContentListPagination hrefFor={page => list.href("${path}", { ...search, page })} label={t("pages.pagination")} pageInfo={${refresh ? "page" : "loaderData"}.pageInfo} />
    </div>
  );
};

export default ListPage;
`;
};

const detailsPage = (page: PageOptions, options: ContentResourceOptions) => {
  const {
    definition,
    definitionPath,
    fields,
    manifest,
    module,
    namespace,
    pages,
    path,
    title,
  } = page;
  const { comments, reactions } = options;
  const edit = pages.has("edit");
  const remove = edit && pages.has("mine");
  const rich = fields.some(field => field.type === "richText");
  const values = fields
    .filter(field => field.name !== title)
    .map(({ name, type }) => {
      const value = `item.${name}`;
      const content =
        type === "richText"
          ? `<RichTextContent content={zodRichTextDocument.parse(${value})} />`
          : type === "boolean"
            ? `{t(${value} ? "pages.yes" : "pages.no")}`
            : `{${value}}`;

      return `      {${value} != null && <section className="flex flex-col gap-2">
        <h2 className="text-muted-foreground text-sm font-medium text-balance">{t("fields.${name}")}</h2>
        <div className="leading-relaxed whitespace-pre-wrap">${content}</div>
      </section>}`;
    });

  return `import type { PluginRoutePageProps } from "@vitnode/core/routing";

${remove ? 'import { TrashIcon } from "@phosphor-icons/react/ssr";\nimport { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";\nimport { Button } from "@vitnode/core/components/ui/button";\nimport { parseContentIdOf } from "@vitnode/core/content";\nimport { useHrefNavigate } from "@vitnode/core/tanstack/link";\nimport { toast } from "sonner";' : ""}
${edit ? 'import { PencilSimpleIcon } from "@phosphor-icons/react/ssr";\nimport { buttonVariants } from "@vitnode/core/components/ui/button";\nimport { HrefLink } from "@vitnode/core/tanstack/link";' : ""}
${rich ? 'import { RichTextContent } from "@vitnode/core/components/rich-text";\nimport { zodRichTextDocument } from "@vitnode/core/content";' : ""}
import { PageTitle } from "@vitnode/core/components/ui/page-title";
${comments ? 'import { ContentComments, contentCommentsQueryOptions, useContentComments } from "@vitnode/core/tanstack/comments";' : ""}
import { contentPageItem${edit ? ", useContentPermissions" : ""} } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
${reactions ? 'import { contentTarget } from "@vitnode/api/content/target";\nimport { ReactionBar } from "@vitnode/core/tanstack/reactions";' : ""}
import { useTranslations } from "use-intl";

${reactions || remove ? `import { ${definition} } from "${definitionPath}";` : ""}
import { manifest } from "${manifest}";

const load = async (slug: string) => {
  const response = await fetcher({
    plugin: manifest.id, method: "get", module: "${module}", path: "/{slug}",
    args: { params: { slug: encodeURIComponent(slug) } },
  });
  if (response.status !== 200 && response.status !== 404)
    throw new Error("Loading ${module} failed.");

  return contentPageItem(response.status === 200 ? await response.json() : null);
};

type Item = Awaited<ReturnType<typeof load>>;
${
  comments
    ? `
const thread = (root: Item["id"]) => ({
  queryKey: [manifest.id, "${module}-comments", root],
  thread: async ({ after, first }: { after: null | string; first: number }) =>
    await fetcher({
      plugin: manifest.id, method: "get", module: "${module}-comments", path: "/thread",
      args: { query: { root: String(root), first, ...(after ? { after } : {}) } },
    }),
});

${options.feed ? "export " : ""}const Comments = ({ root }: { root: Item["id"] }) => {
  const comments = useContentComments({
    ...thread(root),
    create: async ({ body, parentId }) =>
      await fetcher({
        plugin: manifest.id, method: "post", module: "${module}-comments", path: "/",
        args: { body: { values: { root, body, parent: parentId } } },
      }),
  });

  return <ContentComments className="border-t pt-6" comments={comments} />;
};
`
    : ""
}
export const route = defineRoute<Item>({
  load: async ({ ${comments ? "context, " : ""}params }) => {
    const item = await load(params.slug);
${comments ? "    await context.queryClient.infiniteQuery(contentCommentsQueryOptions(thread(item.id))).catch(() => null);" : ""}

    return item;
  },
  head: ({ loaderData }) => ({ title: loaderData?.${title} }),
});

const DetailsPage = ({ loaderData: item }: PluginRoutePageProps<Item>) => {
  const t = useTranslations("${namespace}");
${
  edit
    ? `  const { canEdit${remove ? ", canDelete" : ""} } = useContentPermissions({
    ids: [item.id],
    queryKey: [manifest.id, "${module}"],
    fetch: async ids => {
      const response = await fetcher({
        plugin: manifest.id, method: "get", module: "${module}", path: "/permissions",
        args: { query: { ids: ids.join(",") } },
      });
      if (response.status !== 200) throw new Error("Loading permissions failed.");

      return await response.json();
    },
  }).of(item.id);`
    : ""
}

${
  remove
    ? `  const navigate = useHrefNavigate();
  const remove = async (close: () => void) => {
    try {
      const id = parseContentIdOf(${definition}, String(item.id));
      if (id === null) throw new Error("Invalid id");
      const result = await fetcher({
        plugin: manifest.id, module: "${module}", method: "post", path: "/{id}/delete",
        args: { params: { id } },
      });
      if (result.status !== 200) throw new Error("Delete failed");
    } catch {
      toast.error(t("pages.delete_error"));
      return;
    }
    close();
    toast.success(t("pages.deleted"));
    await navigate("${pages.has("list") ? path : "/"}", { replace: true });
  };`
    : ""
}
  return (
    <article className="container mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 wrap-anywhere">
      <PageTitle back={{ href: "${pages.has("list") ? path : "/"}", label: t("pages.back") }} h1={item.${title}}>
${
  edit
    ? `        {canEdit && <HrefLink className={buttonVariants({ variant: "outline" })} href={"${path}/" + item.id + "/edit"}>
          <PencilSimpleIcon aria-hidden weight="duotone" />{t("pages.edit")}
        </HrefLink>}`
    : ""
}
${
  remove
    ? `        {canDelete && <ConfirmActionAlertDialog
          title={t("pages.delete_title", { title: item.${title} })}
          description={t("pages.delete_description")}
          textSubmit={t("pages.delete")}
          onSubmit={async ({ onClose }) => await remove(onClose)}
        >
          <Button variant="destructive"><TrashIcon aria-hidden weight="duotone" />{t("pages.delete")}</Button>
        </ConfirmActionAlertDialog>}`
    : ""
}
      </PageTitle>
${values.join("\n")}
${reactions ? `      <ReactionBar target={contentTarget(manifest.id, ${definition}, item.id)} />` : ""}
${comments ? "      <Comments key={item.id} root={item.id} />" : ""}
    </article>
  );
};

export default DetailsPage;
`;
};

export const planContentPages = (
  ctx: GenerateContext,
  name: string,
  options: ContentResourceOptions,
  resource: ContentResourceResult,
): void => {
  if (!options.pages) return;
  const pages = new Set(options.pages.split(",").map(key => key.trim()));
  const { plan, project } = ctx;
  const directory = `src/pages/${name}`;
  const entity = resource.contentTypeId.split(".").slice(1).join("_");
  const namespace = `${project.id}.content.${entity}`;
  const fields = options.fields.filter(
    field => field.type !== "slug" && field.type !== "file[]",
  );
  const title = fields.find(field => field.type === "text" && !field.optional);
  if (!title) throw new UserError("Public pages need a title field.");
  const from = `${directory}/details-page.tsx`;
  const path = `/${resource.publicPath}`;
  const page = {
    definition: `${camelCase(name)}ContentType`,
    definitionPath: specifierFor(project, from, `src/content/${name}.ts`, true),
    fields,
    manifest: specifierFor(project, from, "src/manifest.gen.ts", true),
    module: `content/${resource.publicPath}`,
    namespace,
    pages,
    path,
    title: title.name,
  };
  const routes = new Map<string, string>();
  const listName = `${camelCase(name)}List`;
  const sorts = options.sort?.split(",").map(key => key.trim()) ?? [];
  const add = (key: string, suffix: string, source: string) => {
    const file = `${directory}/${key}-page.tsx`;
    const url = path + suffix;
    const messages = [namespace];
    const discussion = key === "details" || (options.feed && key === "list");
    if (options.comments && discussion) {
      messages.push("core.comments");
    }
    routes.set(
      url,
      `page("${url}", {
    component: lazy(() => import("./pages/${name}/${key}-page")),
    messages: ${JSON.stringify(messages)},${key === "list" ? `\n    search: ${listName}.parseSearch,` : ""}${key === "create" || key === "edit" || key === "mine" ? '\n    requires: "authenticated",' : ""}
  })`,
    );
    parseSource(file, source);
    plan.create(file, source, `public page ${url}`);
  };

  if (pages.has("list")) {
    plan.create(
      `${directory}/list.ts`,
      `import { defineContentList } from "@vitnode/core/tanstack/content";

export const ${listName} = defineContentList({
  defaultSort: "newest",
  sorts: {
    newest: { order: "desc", orderBy: "publishedAt" },
${sorts.map(field => `    by_${field}: { order: "asc", orderBy: "${field}" },`).join("\n")}
  },
});
`,
      "public list search and sorting",
    );
    if (options.tests) {
      plan.create(
        `${directory}/list.test.ts`,
        `import { expect, it } from "vitest";

import { ${listName} as list } from "./list";

it("keeps the sort and page of a shared ${name} link", () => {
  const search = list.parseSearch({ page: "3", sort: "${sorts[0] ? `by_${sorts[0]}` : "newest"}" });

  expect(list.apiQuery(search)).toMatchObject({
    page: "3", orderBy: "${sorts[0] ?? "publishedAt"}",
  });
});
`,
        "public list regression test",
      );
    }
    if (options.feed) {
      const file = `${directory}/feed-card.tsx`;
      const source = contentFeedCard(page);
      parseSource(file, source);
      plan.create(file, source, "social feed card");
    }
    add(
      "list",
      "",
      listPage(page, listName, !!options.search, !!sorts.length, options.feed),
    );
  }
  if (pages.has("create"))
    add(
      "create",
      "/create/new",
      contentFormPage(page, false, !!options.approval),
    );
  if (pages.has("edit"))
    add("edit", "/:id/edit", contentFormPage(page, true, !!options.approval));
  if (pages.has("mine")) add("mine", "/owner/items", contentOwnerPage(page));
  if (pages.has("details"))
    add("details", "/:slug", detailsPage(page, options));

  register(ctx, routes, pages.has("list") ? listName : null, `./pages/${name}`);
  const label = humanize(name).toLowerCase();
  const labels = {
    back: pages.has("list") ? `Back to ${label}` : "Back home",
    create: options.feed ? "Write a post" : "Create",
    ...(options.feed
      ? {
          comments: "Comments",
          deleted_user: "Deleted member",
          hidden: "Post hidden",
          hide: "Hide",
          hide_description: "The post will disappear from the public feed.",
          hide_error: "Could not hide the post. Refresh and try again.",
          hide_title: "Hide “{title}”?",
          loading_comments: "Loading comments…",
          post: "Post",
        }
      : {}),
    ...(pages.has("mine")
      ? {
          delete: "Delete",
          delete_description: "You cannot undo this action.",
          delete_error: "Could not delete the record. Refresh and try again.",
          delete_title: "Delete “{title}”?",
          deleted: "Record deleted",
          live: "Published",
          mine: `My ${label}`,
          mine_empty: "No submissions on this page.",
          next: "Next",
          previous: "Previous",
          refresh: "Refresh",
          reload_error: "Could not refresh the list. Try again.",
        }
      : {}),
    draft: "Draft saved",
    edit: "Edit",
    empty: `No ${label} yet.`,
    forbidden: "You cannot edit this record.",
    missing: "This record could not be found.",
    no: "No",
    no_results: "No results. Try a different search.",
    no_sections: "No sections are available for submissions yet.",
    order: "Sort by",
    pagination: `Browse ${label}`,
    pending: "Sent for approval",
    pending_create:
      "A moderator will review this submission before it appears.",
    pending_edit:
      "The published version stays visible while your changes are reviewed.",
    private: "This draft is private.",
    rejected: "A moderator declined this submission.",
    save: "Save",
    saved: "Saved",
    search: `Search ${label}`,
    section: "Section",
    signed_out: "Sign in to edit this record.",
    sort: {
      newest: "Newest first",
      ...Object.fromEntries(
        sorts.map(key => [
          `by_${key}`,
          humanize(key.replace(/([A-Z])/g, " $1").toLowerCase()),
        ]),
      ),
    },
    yes: "Yes",
  };
  planLabels(ctx, {
    [project.id]: { content: { [entity]: { pages: labels } } },
  });
};
