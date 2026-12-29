import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowRightIcon,
  MagnifyingGlassIcon,
  PackageIcon,
  ReceiptIcon,
  ShoppingBagIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation, useRouter } from "@tanstack/react-router";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Input } from "@vitnode/core/components/ui/input";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useFormatter } from "use-intl";

import { orderHref, pageNumber, pageSize, prices, sorts } from "../storefront";
import { check, plugin, useText, Waiting } from "./shared";

const Storefront = ({ params }: PluginRoutePageProps) => {
  const t = useText();
  const router = useRouter();
  const format = useFormatter();
  const signedIn = !!useSessionQuery().data?.user;
  const member = (href: string) =>
    signedIn ? href : "/login?returnTo=" + encodeURIComponent(href);
  const search = useLocation({ select: l => l.searchStr });
  const criteria = new URLSearchParams(search);
  const page = pageNumber(criteria.get("page"));
  const link = (next: number) => {
    const values = new URLSearchParams(criteria);
    values.set("page", String(next));
    return "/commerce?" + values.toString();
  };
  const id = params.id;
  const filters = id
    ? { id }
    : {
        q: criteria.get("q")?.trim().slice(0, 100),
        category: criteria.get("category")?.slice(0, 100),
        price: prices.find(v => v === criteria.get("price")),
        sort: sorts.find(v => v === criteria.get("sort")),
        page: String(page),
      };
  const redirect = !id && criteria.has("source");
  const query = useQuery({
    queryKey: [plugin, "catalog", filters],
    enabled: !redirect,
    queryFn: async () =>
      check(
        await fetcher({
          plugin,
          module: "shop",
          method: "get",
          path: "/catalog",
          args: { query: filters },
        }),
      ),
  });
  if (redirect) return <Navigate replace search to="/commerce/orders" />;
  if (!query.data || query.error) return <Waiting query={query} />;
  const { name, items, categories, total, enabled } = query.data;
  const detail = id ? items[0] : undefined;
  const pages = Math.ceil(total / pageSize);
  const price = (amount: number, currency: string) =>
    amount
      ? format.number(amount / 100, { style: "currency", currency })
      : t("freeOnly");

  return (
    <section className="mx-auto max-w-6xl space-y-5 p-4 wrap-anywhere">
      <PageTitle
        back={id ? { href: "/commerce" + search, label: t("shop") } : undefined}
        h1={detail?.name ?? (name || t("shop"))}
        desc={detail?.category ?? t("shop_desc")}
      >
        <HrefLink
          className={buttonVariants({ variant: "outline" })}
          href={member("/commerce/orders")}
        >
          <ReceiptIcon aria-hidden weight="duotone" />
          {t("purchases")}
        </HrefLink>
      </PageTitle>
      {!id && enabled && (
        <form
          className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]"
          key={search}
          onSubmit={event => {
            event.preventDefault();
            const values = new URLSearchParams();
            for (const [k, v] of new FormData(event.currentTarget)) {
              if (typeof v === "string" && v.trim()) values.set(k, v.trim());
            }
            const href = "/commerce?" + values.toString();
            void router.navigate({ href });
          }}
          role="search"
        >
          <Input
            aria-label={t("search")}
            defaultValue={filters.q}
            maxLength={100}
            name="q"
            placeholder={t("search")}
            type="search"
          />
          <NativeSelect
            aria-label={t("category")}
            className="w-full"
            defaultValue={filters.category}
            name="category"
          >
            <option value="">{t("allCategories")}</option>
            {categories.map(category => (
              <option key={category}>{category}</option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("pricing")}
            className="w-full"
            defaultValue={filters.price}
            name="price"
          >
            {prices.map(v => (
              <option key={v} value={v}>
                {v === "all" ? t("pricing") : t(v)}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("sort")}
            className="w-full"
            defaultValue={filters.sort}
            name="sort"
          >
            {sorts.map(v => (
              <option key={v} value={v}>
                {t(`sort_${v}`)}
              </option>
            ))}
          </NativeSelect>
          <Button className="sm:col-span-2 lg:col-span-1" type="submit">
            <MagnifyingGlassIcon aria-hidden />
            {t("apply")}
          </Button>
        </form>
      )}
      {!items.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>
              {t(enabled ? "unavailable" : "closed")}
            </EmptyTitle>
            {enabled && <EmptyDescription>{t("reset_desc")}</EmptyDescription>}
          </EmptyHeader>
          {enabled && (
            <HrefLink className={buttonVariants()} href="/commerce">
              {t("reset")}
            </HrefLink>
          )}
        </Empty>
      ) : detail ? (
        <div className="grid gap-4 md:grid-cols-2">
          {detail.terms.map(term => (
            <Card key={term.name} render={<article />}>
              <CardContent className="flex h-full flex-col gap-3">
                <h2 className="text-xl font-semibold">{term.name}</h2>
                {term.summary && <p>{term.summary}</p>}
                <p className="text-muted-foreground mt-auto text-sm">
                  {t("duration", { days: term.days })}
                </p>
                <p className="text-2xl font-semibold">
                  {price(term.amount, detail.currency)}
                </p>
                <HrefLink
                  className={buttonVariants()}
                  href={member(orderHref(detail.id, term.name))}
                >
                  <ShoppingBagIcon aria-hidden weight="duotone" />
                  {t(signedIn ? "choose" : "signIn")}
                </HrefLink>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 text-sm">
            <p aria-live="polite">{t("results", { total })}</p>
            {search && (
              <HrefLink
                className={buttonVariants({ variant: "ghost", size: "sm" })}
                href="/commerce"
              >
                {t("reset")}
              </HrefLink>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(item => {
              const first = item.terms[0];
              if (!first) return null;
              const href = "/commerce/products/" + String(item.id) + search;
              return (
                <Card key={item.id} render={<article />}>
                  <CardContent className="flex h-full flex-col gap-3">
                    <Badge variant="info">{item.category}</Badge>
                    <h2 className="text-lg font-semibold">{item.name}</h2>
                    <p className="text-muted-foreground text-sm">
                      {first.summary || first.name}
                    </p>
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        {first.amount && item.terms.length > 1
                          ? t("from", {
                              price: price(first.amount, item.currency),
                            })
                          : price(first.amount, item.currency)}
                      </p>
                      <HrefLink
                        aria-label={t("view", { name: item.name })}
                        className={buttonVariants({ variant: "outline" })}
                        href={href}
                      >
                        {t("details")}
                        <ArrowRightIcon aria-hidden />
                      </HrefLink>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
      {!id && pages > 1 && (
        <nav
          aria-label={t("pages")}
          className="flex flex-wrap items-center justify-center gap-3"
        >
          {page > 1 && (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={link(page - 1)}
            >
              {t("previous")}
            </HrefLink>
          )}
          <span>{t("page", { page, pages })}</span>
          {page < pages && (
            <HrefLink
              className={buttonVariants({ variant: "outline" })}
              href={link(page + 1)}
            >
              {t("next")}
            </HrefLink>
          )}
        </nav>
      )}
    </section>
  );
};
export default Storefront;
