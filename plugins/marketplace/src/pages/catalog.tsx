import {
  SealCheckIcon,
  ShoppingBagIcon,
  StorefrontIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardContent } from "@vitnode/core/components/ui/card";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";

import {
  Placeholder,
  plugin,
  RequestFailure,
  profileHref,
  small,
  useMoney,
  useText,
} from "./shared";

const loadDirectory = async () => {
  const res = await fetcher({
    plugin,
    module: "market",
    method: "get",
    path: "/",
  });
  if (res.status !== 200) throw new RequestFailure(res.status);
  return res.json();
};
export type Catalog = Awaited<ReturnType<typeof loadDirectory>>;
export const directoryOptions = (viewer: number | null) =>
  queryOptions({
    queryKey: [plugin, "directory", viewer],
    queryFn: loadDirectory,
    staleTime: 15000,
  });
export const Monogram = ({ name }: { name: string }) => (
  <span
    aria-hidden
    className="bg-primary/10 text-primary inline-flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-semibold uppercase"
  >
    {name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(s => Array.from(s)[0])
      .join("")}
  </span>
);

export const Offers = ({
  items,
  sellers,
  signedIn,
}: {
  items: Catalog["listings"];
  sellers?: Catalog["sellers"];
  signedIn: boolean;
}) => {
  const t = useText(),
    money = useMoney();
  const byId = new Map(sellers?.map(s => [s.id, s]));
  if (!items.length) return <Placeholder title={t("no_products")} />;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(item => {
        const seller = byId.get(item.sellerId);
        const purchase =
          "/commerce?source=" + encodeURIComponent(item.source ?? "");
        return (
          <Card key={item.id} render={<li />}>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Badge
                  variant="secondary"
                  className="h-auto min-h-5 max-w-full wrap-anywhere whitespace-normal"
                >
                  {item.category}
                </Badge>
                <span className="text-muted-foreground text-sm">
                  {t("term", { days: item.days })}
                </span>
              </div>
              <div className="grid gap-1">
                <h3 className="text-xl font-semibold text-balance wrap-anywhere">
                  {item.name}
                </h3>
                {seller && (
                  <HrefLink
                    className="text-muted-foreground flex w-fit items-center gap-1.5 text-sm wrap-anywhere underline-offset-4 hover:underline"
                    href={profileHref(seller.id)}
                  >
                    <StorefrontIcon
                      aria-hidden
                      weight="duotone"
                      className="size-4 shrink-0"
                    />
                    {seller.name}
                    <SealCheckIcon
                      className="text-primary size-4 shrink-0"
                      aria-label={t("verified")}
                      weight="duotone"
                    />
                  </HrefLink>
                )}
              </div>
              {item.description && <p className={small}>{item.description}</p>}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                <strong className="text-lg font-semibold wrap-anywhere tabular-nums">
                  {item.amount ? money(item.amount, item.currency) : t("free")}
                </strong>
                {!item.source && (
                  <span className={small}>{t("unavailable")}</span>
                )}
                {item.source && (
                  <HrefLink
                    className={buttonVariants({ variant: "outline" })}
                    href={
                      signedIn
                        ? purchase
                        : "/login?returnTo=" + encodeURIComponent(purchase)
                    }
                  >
                    <ShoppingBagIcon aria-hidden weight="duotone" />
                    {t(item.amount ? "buy" : "get")}
                    <span className="sr-only"> {item.name}</span>
                  </HrefLink>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </ul>
  );
};
