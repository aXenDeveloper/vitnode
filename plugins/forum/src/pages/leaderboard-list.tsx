import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  MedalIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { countFormatter } from "@vitnode/core/components/ui/sliding-number-utils";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useLocale } from "@vitnode/core/tanstack/i18n";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useTranslations } from "use-intl";

import { type Board, leaderboardHref } from "@/leaderboards";
import { manifest } from "@/manifest.gen";

const Ranking = ({ metric, period, limit }: Board & { limit?: number }) => {
  const t = useTranslations("@vitnode/forum.leaderboards");
  const formatter = countFormatter(useLocale(), false);
  const session = useSessionQuery();
  const viewer = session.data?.user?.id ?? null;
  // Never serialize member-specific ranks into a widget's shared, cached page.
  const query = useQuery({
    queryKey: [manifest.id, "leaderboards", viewer, metric, period],
    enabled: typeof document !== "undefined" && !session.isPending,
    staleTime: 15_000,
    queryFn: async () => {
      const result = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "get",
        path: "/leaderboards",
        args: { query: { metric, period } },
      });
      if (!result.ok) throw new Error("Cannot load leaderboard");
      return await result.json();
    },
  });
  const rows = query.data?.slice(0, limit);
  return (
    <Card render={<section />} size={limit ? "sm" : "default"}>
      <CardHeader>
        <CardTitle render={<h2 />}>{t(`metrics.${metric}`)}</CardTitle>
        <CardAction className="text-muted-foreground text-sm">
          {t(`periods.${period}`)}
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span>{t("error")}</span>
            <Button
              variant="outline"
              isLoading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <ArrowClockwiseIcon aria-hidden weight="duotone" />
              {t("retry")}
            </Button>
          </div>
        ) : null}
        {query.isPending ? (
          <div className="flex flex-col gap-2" aria-busy>
            {Array.from({ length: Math.min(limit ?? 5, 5) }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : rows?.length === 0 ? (
          <p className="text-muted-foreground py-5 text-sm leading-relaxed">
            {t("empty")}
          </p>
        ) : rows ? (
          <ol className="divide-y">
            {rows.map(row => (
              <li key={row.id} className="flex items-center gap-3 py-3">
                <span className="text-muted-foreground w-6 shrink-0 text-center text-sm font-medium tabular-nums">
                  {row.rank}
                </span>
                {row.rank <= 3 ? (
                  <MedalIcon
                    aria-hidden
                    weight="duotone"
                    className={
                      row.rank === 1
                        ? "size-6 shrink-0 text-warn"
                        : row.rank === 2
                          ? "size-6 shrink-0 text-muted-foreground"
                          : "size-6 shrink-0 text-primary"
                    }
                  />
                ) : (
                  <span className="size-6 shrink-0" />
                )}
                <HrefLink
                  href={`/users/${encodeURIComponent(row.nameCode)}`}
                  className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline"
                >
                  {row.name}
                </HrefLink>
                <SlidingNumber
                  className="text-lg font-semibold tabular-nums"
                  value={row.score}
                  formatter={formatter}
                />
              </li>
            ))}
          </ol>
        ) : null}
      </CardContent>
      {limit ? (
        <CardFooter>
          <HrefLink
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
            href={leaderboardHref({ metric, period })}
          >
            {t("full")}
            <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
          </HrefLink>
        </CardFooter>
      ) : null}
    </Card>
  );
};
export default Ranking;
