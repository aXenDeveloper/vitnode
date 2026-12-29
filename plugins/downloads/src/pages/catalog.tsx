import {
  ArrowRightIcon,
  BooksIcon,
  DownloadSimpleIcon,
  FilePdfIcon,
  PackageIcon,
  ShoppingBagIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { defaultStringifySearch, useRouter } from "@tanstack/react-router";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Input } from "@vitnode/core/components/ui/input";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import {
  sessionQueryOptions,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { useState } from "react";

import type { Resource } from "../schemas";

import { catalogAction } from "./catalog-actions";
import { catalogOptions } from "./catalog-data";
import { ClaimButton, DownloadLink } from "./edition";
import { filterResources } from "./filter";
import {
  Placeholder,
  resourceHref,
  Results,
  shell,
  useCatalogFilter,
  useText,
} from "./shared";

export const route = defineRoute<undefined>({
  load: async ({ context: { queryClient } }) => {
    const userId =
      queryClient.getQueryData(sessionQueryOptions().queryKey)?.user?.id ??
      null;
    await queryClient.query(catalogOptions(userId)).catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({
    title: t("@vitnode/downloads.ui.catalog"),
    description: t("@vitnode/downloads.ui.catalog_desc"),
  }),
});

const ResourceAction = ({
  item,
  search,
  signedIn,
}: {
  item: Resource;
  search: string;
  signedIn: boolean;
}) => {
  const t = useText();
  const action = catalogAction(item.editions, signedIn);
  if (action.kind === "download")
    return <DownloadLink release={action.release} />;
  if (action.kind === "claim")
    return <ClaimButton download={action.release} edition={action.edition} />;
  if (action.kind === "login")
    return (
      <HrefLink
        className={buttonVariants()}
        href={
          "/login?returnTo=" + encodeURIComponent(resourceHref(item.id, search))
        }
      >
        <DownloadSimpleIcon aria-hidden weight="duotone" />
        {t("download")}
      </HrefLink>
    );
  if (action.kind === "buy")
    return (
      <HrefLink
        className={buttonVariants()}
        href={`/commerce?source=downloads:edition:${action.edition.id}`}
      >
        <ShoppingBagIcon aria-hidden weight="duotone" />
        {t("buy")}
      </HrefLink>
    );
  return (
    <HrefLink
      className={buttonVariants({ variant: "outline" })}
      href={resourceHref(item.id, search)}
    >
      <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
      {t(item.editions.length > 1 ? "editions" : "details")}
    </HrefLink>
  );
};

const ResourceRow = ({
  item,
  search,
  signedIn,
}: {
  item: Resource;
  search: string;
  signedIn: boolean;
}) => {
  const t = useText();
  const href = resourceHref(item.id, search);
  const pdf = item.editions.some(e =>
    e.releases[0]?.filename.toLowerCase().endsWith(".pdf"),
  );
  const Icon = pdf ? FilePdfIcon : PackageIcon;
  const owned = item.editions.some(e => e.grants.some(g => g.active));
  return (
    <li className="hover:bg-muted/60 flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-center sm:gap-5 sm:p-5">
      <HrefLink
        href={href}
        className="group flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-5"
      >
        <span className="bg-muted text-foreground grid size-11 shrink-0 place-items-center rounded-xl sm:size-14">
          <Icon aria-hidden className="size-6 sm:size-7" weight="duotone" />
        </span>
        <div className="flex min-w-0 grow flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-balance wrap-anywhere underline-offset-4 group-hover:underline">
              <span {...sharedItemPart(href, "title")}>{item.name}</span>
            </h2>
            {owned && <Badge variant="success">{t("owned")}</Badge>}
          </div>
          {item.description && (
            <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed wrap-anywhere">
              {item.description}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {item.editions.map(edition => (
              <Badge
                key={edition.id}
                variant="outline"
                className="h-auto min-h-5 wrap-anywhere whitespace-normal"
              >
                {edition.name} {edition.releases[0]?.version}{" "}
                {edition.free ? "· " + t("free") : ""}
              </Badge>
            ))}
          </div>
        </div>
      </HrefLink>
      <ResourceAction item={item} search={search} signedIn={signedIn} />
    </li>
  );
};

const CatalogList = ({
  items,
  signedIn,
}: {
  items: Resource[];
  signedIn: boolean;
}) => {
  const t = useText();
  const router = useRouter();
  const initialSearch = useCatalogFilter();
  const [search, setSearch] = useState(initialSearch);
  const filter = (value: string) => {
    setSearch(value);
    const { pathname, search: params } = router.latestLocation as {
      pathname: string;
      search: Record<string, unknown>;
    };
    void router.navigate({
      replace: true,
      resetScroll: false,
      href:
        pathname + defaultStringifySearch({ ...params, q: value || undefined }),
    });
  };
  if (!items.length) return <Placeholder title={t("empty")} />;
  const filtered = filterResources(items, search);
  return (
    <>
      <Input
        aria-label={t("search")}
        className="max-w-md"
        onChange={event => filter(event.target.value)}
        placeholder={t("search")}
        type="search"
        value={search}
      />
      {filtered.length ? (
        <Card>
          <CardPanel render={<ul />}>
            {filtered.map(item => (
              <ResourceRow
                item={item}
                key={item.id}
                search={search}
                signedIn={signedIn}
              />
            ))}
          </CardPanel>
        </Card>
      ) : (
        <Placeholder title={t("no_results")}>
          <Button onClick={() => filter("")} variant="outline">
            <XIcon aria-hidden />
            {t("clear")}
          </Button>
        </Placeholder>
      )}
    </>
  );
};

const Catalog = () => {
  const t = useText();
  const userId = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(catalogOptions(userId));
  return (
    <section className={shell}>
      <PageTitle desc={t("catalog_desc")} h1={t("catalog")}>
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href="/downloads/library"
        >
          <BooksIcon aria-hidden weight="duotone" />
          {t("library")}
        </HrefLink>
      </PageTitle>
      <Results query={query}>
        {({ items, signedIn }) => (
          <CatalogList items={items} signedIn={signedIn} />
        )}
      </Results>
    </section>
  );
};
export default Catalog;
