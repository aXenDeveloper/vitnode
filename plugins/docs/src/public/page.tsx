import type { PluginRoutePageProps } from "@vitnode/core/routing";
import type { ComponentProps } from "react";

import {
  ArrowLeftIcon,
  ArrowSquareOutIcon,
  BookOpenIcon,
  PencilSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { notFound, redirect, useRouterState } from "@tanstack/react-router";
import { CopyButton } from "@vitnode/core/components/ui/copy-button";
import {
  internalDestination,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { loadMainShell, MainHeader } from "@vitnode/core/tanstack/layout";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedPagePart } from "@vitnode/core/tanstack/view-transitions";
import { Cards } from "fumadocs-ui/components/card";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { DocsLayout } from "fumadocs-ui/layouts/spacious";
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
} from "fumadocs-ui/layouts/spacious/page";
import {
  TOCDropdown,
  TOCPopover,
  TOCProvider,
} from "fumadocs-ui/layouts/spacious/page/slots/toc";
import {
  Sidebar,
  SidebarDrawer,
  SidebarProvider,
} from "fumadocs-ui/layouts/spacious/slots/sidebar";
import defaultMdxComponents from "fumadocs-ui/mdx";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import { use, useEffect, useMemo } from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";
import { docsOptions, loadMdx } from "virtual:vitnode-docs";

import { Callout } from "../ui/callout";
import { Card } from "../ui/card";
import { DocsCodeBlock } from "../ui/code-block";
import { ScrollSpyToc } from "../ui/scroll-spy-toc";
import { DocsArticle } from "./article";
import { docsUrl } from "./catalog";
import { getAdminPage, inventory } from "./data";
import { documentText } from "./markdown";
import { directoryPages, navigation } from "./navigation";
import { docsHeadings } from "./rich-text";
import { docsSearchSource } from "./search-source";

const components = {
  ...defaultMdxComponents,
  pre: DocsCodeBlock,
  Callout,
  Card,
  Cards,
  Step,
  Steps,
  Tab,
  Tabs,
};

// Keys come only from the build manifest, never directly from a URL. React
// needs the same Promise after suspending, including on initial hydration.
const modules = new Map<string, ReturnType<typeof loadMdx>>();
// oxlint-disable-next-line typescript/promise-function-async -- React use() needs a stable thenable.
const mdxModule = (file: string) => {
  const cached = modules.get(file);
  if (cached) return cached;
  const pending = loadMdx(file);
  modules.set(file, pending);
  void pending.catch(() => modules.delete(file));
  return pending;
};

const loadPage = async (locale: string, path: string) => {
  const { root, byPath, pages, admin, redirects } = await inventory(locale);
  const target = redirects.get(path);
  if (
    target !== undefined &&
    target !== path &&
    (pages.has(target) || admin.has(target))
  ) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      ...internalDestination(docsUrl(docsOptions.baseUrl, target)),
      statusCode: 301,
    });
  }
  const entry = byPath.get(path);
  const file = pages.get(path);
  const item =
    !file && admin.has(path) ? await getAdminPage(locale, path) : null;
  if (!entry || (!file && !item && entry.kind !== "folder")) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }
  if (file) await mdxModule(file.file);
  return {
    path,
    root,
    url: docsUrl(docsOptions.baseUrl, path),
    title: file?.title ?? item?.title ?? entry.name,
    description: file?.description ?? item?.description,
    file: file?.file,
    item,
    children: !file
      ? (entry.children ?? []).filter(child => child.path !== path)
      : [],
  };
};

export const route = defineRoute({
  load: async ({ context, params }) => {
    const path = (params._splat ?? "").replace(/\/+$/, "");
    const [page] = await Promise.all([
      loadPage(context.locale, path),
      loadMainShell(context, {
        location: { pathname: docsUrl(docsOptions.baseUrl, path) },
      }),
    ]);
    return page;
  },
  head: ({ loaderData, t }) => ({
    title: loaderData?.title ?? t("@vitnode/docs.reader.title"),
    description: loaderData?.description,
    alternates: loaderData?.item
      ? { [loaderData.item.locale]: loaderData.url }
      : undefined,
    canonical: loaderData?.url,
    openGraph: { type: "article" },
    robots: loaderData ? "index, follow" : "noindex, nofollow",
  }),
});

type Page = Awaited<ReturnType<typeof loadPage>>;

const repositoryLink = (file?: string) => {
  const repository = docsOptions.repository;
  if (!file || !repository || !/^https?:\/\//i.test(repository.url))
    return undefined;
  const path = [repository.branch, repository.path, file]
    .flatMap(segment => segment.split("/"))
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  return `${repository.url.replace(/\/$/, "")}/blob/${path}`;
};

const PageActions = ({ page }: { page: Page }) => {
  const { data } = useSessionQuery();
  const t = useTranslations("@vitnode/docs.reader");
  const isAdmin = data?.user?.isAdmin === true;
  const repository = repositoryLink(page.file);
  const adminQuery = page.item
    ? `item=${page.item.id}`
    : `file=${encodeURIComponent(page.path)}`;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <CopyButton
        content={async () => await documentText(page.item ?? page)}
        size="sm"
        variant="secondary"
      >
        {t("copy")}
      </CopyButton>
      {(isAdmin || docsOptions.showSource) && (
        <span className="text-muted-foreground">
          {page.file ? t("files") : t("admin")}
        </span>
      )}
      {repository && (
        <a
          className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
          href={repository}
        >
          <ArrowSquareOutIcon aria-hidden weight="duotone" />
          {t("source")}
        </a>
      )}
      {isAdmin && (
        <HrefLink
          className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
          href={`/admin/docs/pages?${adminQuery}`}
        >
          <PencilSimpleIcon aria-hidden weight="duotone" />
          {t("admin")}
        </HrefLink>
      )}
    </div>
  );
};

// Match the Spacious panel's container breakpoint for the header dropdown.
const ReaderToc = () => {
  const t = useTranslations("@vitnode/docs.reader");
  return (
    <ScrollSpyToc
      className="layout:[--fd-toc-width:--spacing(76)] sticky top-(--fd-docs-row-3) h-[calc(var(--fd-docs-height)-var(--fd-docs-row-3))] w-(--fd-toc-width) shrink-0 overflow-clip ps-16 pt-8 pb-4 max-md:hidden @max-5xl:invisible @max-5xl:w-0 @max-5xl:ps-0"
      id="nd-toc"
      label={t("on_this_page")}
    />
  );
};

const tocSlots = {
  dropdown: TOCDropdown,
  main: ReaderToc,
  popover: TOCPopover,
  provider: TOCProvider,
};

const Reader = ({ page }: { page: Page }) => {
  const t = useTranslations("@vitnode/docs.reader");
  const format = useFormatter();
  const mdx = page.file ? use(mdxModule(page.file)) : undefined;
  const toc = useMemo(
    () => mdx?.toc ?? (page.item ? docsHeadings(page.item.content) : []),
    [mdx, page.item],
  );
  const Body = mdx?.default;
  const hash = useRouterState({ select: state => state.location.hash });
  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, [hash, page.path]);
  const cards = directoryPages(page.children);
  return (
    <DocsPage
      data-page-region={docsOptions.baseUrl}
      slots={{ toc: tocSlots }}
      tableOfContent={{ single: true }}
      tableOfContentPopover={{ style: "clerk" }}
      toc={toc}
    >
      <header className="flex min-w-0 flex-col gap-3 border-b pb-6">
        {page.path && (
          <HrefLink
            className="inline-flex w-fit items-center gap-1 text-sm underline-offset-4 hover:underline"
            data-page-transition="back"
            href={docsOptions.baseUrl}
          >
            <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
            {t("back")}
          </HrefLink>
        )}
        <DocsTitle className="text-3xl tracking-tight text-balance wrap-anywhere">
          <span {...sharedPagePart("title")}>{page.title || t("title")}</span>
        </DocsTitle>
        <DocsDescription className="mb-0 max-w-prose leading-relaxed text-pretty">
          {page.description}
        </DocsDescription>
        {(page.file ?? page.item) && <PageActions page={page} />}
      </header>
      <DocsBody className="min-w-0 pt-3">
        {Body ? (
          <Body components={components} />
        ) : page.item ? (
          <DocsArticle content={page.item.content} />
        ) : null}
        {cards.length ? (
          <Cards>
            {cards.map(card => (
              <Card
                href={card.url}
                icon={card.icon}
                key={card.url}
                title={card.name}
              />
            ))}
          </Cards>
        ) : !Body && !page.item ? (
          <p>{t("empty")}</p>
        ) : null}
      </DocsBody>
      {page.item?.updatedAt && (
        <time
          className="text-muted-foreground text-sm"
          dateTime={page.item.updatedAt}
        >
          {t("updated", {
            date: format.dateTime(new Date(page.item.updatedAt), {
              dateStyle: "long",
            }),
          })}
        </time>
      )}
    </DocsPage>
  );
};

const SidebarWithHeader = ({
  children,
  ...props
}: ComponentProps<typeof SidebarProvider>) => (
  <SidebarProvider {...props}>
    <MainHeader firstSearchSourceId={docsSearchSource.id} variant="bar" />
    {children}
  </SidebarProvider>
);

const Title = () => {
  const t = useTranslations("@vitnode/docs.reader");
  return (
    <HrefLink
      className="inline-flex items-center gap-2"
      href={docsOptions.baseUrl}
    >
      <BookOpenIcon aria-hidden weight="duotone" />
      {t("title")}
    </HrefLink>
  );
};

const DocsReader = ({ loaderData }: PluginRoutePageProps<Page>) => {
  const t = useTranslations("@vitnode/docs.reader");
  const locale = useLocale();
  const tree = useMemo(
    () => navigation(loaderData.root, t("title")),
    [loaderData.root, t],
  );
  return (
    <RootProvider
      i18n={{
        locale,
        translations: { "On this page": t("on_this_page") },
      }}
      search={{ enabled: false }}
      theme={{ enabled: false }}
    >
      <div className="[--fd-banner-height:--spacing(14)]">
        <DocsLayout
          searchToggle={{ enabled: false }}
          slots={{
            navTitle: Title,
            sidebar: {
              drawer: SidebarDrawer,
              main: Sidebar,
              provider: SidebarWithHeader,
            },
          }}
          themeSwitch={{ enabled: false }}
          tree={tree}
        >
          <Reader key={loaderData.path} page={loaderData} />
        </DocsLayout>
      </div>
    </RootProvider>
  );
};

export default DocsReader;
