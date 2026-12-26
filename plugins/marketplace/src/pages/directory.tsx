import {
  ArrowRightIcon,
  ReceiptIcon,
  StorefrontIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { defaultStringifySearch, useRouter } from "@tanstack/react-router";
import { buttonVariants } from "@vitnode/core/components/ui/button";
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

import { Monogram, Offers, directoryOptions, type Catalog } from "./catalog";
import {
  Placeholder,
  profileHref,
  Results,
  shell,
  small,
  useText,
} from "./shared";
export const route = defineRoute<undefined>({
  load: async ({ context: { queryClient } }) => {
    const id =
      queryClient.getQueryData(sessionQueryOptions().queryKey)?.user?.id ??
      null;
    await queryClient.query(directoryOptions(id)).catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({
    title: t("@vitnode/marketplace.ui.title"),
    description: t("@vitnode/marketplace.ui.intro"),
  }),
});
export const DirectoryContent = ({ catalog }: { catalog: Catalog }) => {
  const t = useText(),
    router = useRouter();
  const [filter, setFilter] = useState(() => {
    const q: unknown = router.latestLocation.search.q;
    return typeof q === "string" ? q : "";
  });
  const term = filter.trim().toLowerCase();
  const sellerMatches = new Set(
    catalog.sellers
      .filter(s => (s.name + " " + s.description).toLowerCase().includes(term))
      .map(s => s.id),
  );
  const matches = catalog.listings.filter(
    p =>
      sellerMatches.has(p.sellerId) ||
      [p.name, p.category, p.description]
        .join(" ")
        .toLowerCase()
        .includes(term),
  );
  for (const item of matches) sellerMatches.add(item.sellerId);
  const visible = catalog.sellers.filter(s => sellerMatches.has(s.id));
  const dashboard = "/marketplace/dashboard";
  return (
    <>
      <PageTitle desc={t("intro")} h1={t("title")}>
        {catalog.signedIn && (
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href="/marketplace/purchases"
          >
            <ReceiptIcon aria-hidden weight="duotone" />
            {t("purchases")}
          </HrefLink>
        )}
        <HrefLink
          className={buttonVariants()}
          href={
            catalog.signedIn
              ? dashboard
              : "/login?returnTo=" + encodeURIComponent(dashboard)
          }
        >
          <StorefrontIcon aria-hidden weight="duotone" />
          {t("dashboard")}
        </HrefLink>
      </PageTitle>
      <Input
        aria-label={t("search")}
        className="max-w-xl"
        placeholder={t("search")}
        type="search"
        value={filter}
        onChange={event => {
          const q = event.target.value;
          setFilter(q);
          void router.navigate({
            href:
              "/marketplace" + defaultStringifySearch({ q: q || undefined }),
            replace: true,
            resetScroll: false,
          });
        }}
      />
      {!visible.length ? (
        <Placeholder title={t(term ? "no_match" : "empty")} />
      ) : (
        <>
          <section className="grid min-w-0 gap-3">
            <h2 className="text-lg font-semibold">{t("verified_sellers")}</h2>
            <ul className="flex gap-3 overflow-x-auto pb-2">
              {visible.map(s => (
                <li className="w-72 max-w-full shrink-0" key={s.id}>
                  <HrefLink
                    className="bg-card text-card-foreground hover:bg-muted/70 group flex h-full items-center gap-3 rounded-xl border p-4 transition-colors"
                    href={profileHref(s.id)}
                  >
                    <Monogram name={s.name} />
                    <span className="grid min-w-0 flex-1 gap-1">
                      <span
                        className="w-fit font-semibold wrap-anywhere underline-offset-4 group-hover:underline"
                        {...sharedItemPart(profileHref(s.id), "title")}
                      >
                        {s.name}
                      </span>
                      <span className={small + " line-clamp-2"}>
                        {s.description}
                      </span>
                    </span>
                    <ArrowRightIcon
                      aria-hidden
                      className="size-4 shrink-0 rtl:rotate-180"
                    />
                  </HrefLink>
                </li>
              ))}
            </ul>
          </section>
          <section className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("products")}</h2>
            <Offers
              items={matches}
              sellers={catalog.sellers}
              signedIn={catalog.signedIn}
            />
          </section>
        </>
      )}
    </>
  );
};
const Directory = () => {
  const id = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(directoryOptions(id));
  return (
    <section className={shell}>
      <Results query={query}>
        {catalog => <DirectoryContent catalog={catalog} />}
      </Results>
    </section>
  );
};
export default Directory;
