import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { ArrowLeftIcon, TrophyIcon } from "@phosphor-icons/react/ssr";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import { useTranslations } from "use-intl";

import { FORUM_FEED_TOP_WINDOWS } from "@/feed-sorts";
import { type Board, leaderboardHref, metrics } from "@/leaderboards";

import Ranking from "./leaderboard-list";

export const route = defineRoute<undefined, Board>({
  head: ({ t }) => ({
    title: t("@vitnode/forum.leaderboards.title"),
    robots: "noindex, follow",
  }),
});

const Leaderboards = ({ search }: PluginRoutePageProps<undefined, Board>) => {
  const t = useTranslations("@vitnode/forum.leaderboards");
  const option = (active: boolean) =>
    active
      ? "bg-primary text-primary-foreground inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium"
      : "hover:bg-muted inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium";
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4 sm:py-8">
      <HrefLink
        className="text-muted-foreground inline-flex w-fit items-center gap-1 text-sm underline-offset-4 hover:underline"
        data-page-transition="back"
        href="/forum"
      >
        <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
        {t("back")}
      </HrefLink>
      <header className="flex flex-col gap-2">
        <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight text-balance">
          <TrophyIcon aria-hidden weight="duotone" />
          {t("title")}
        </h1>
        <p className="text-muted-foreground leading-relaxed text-pretty">
          {t("description")}
        </p>
      </header>
      <nav aria-label={t("metric")} className="flex flex-wrap gap-1">
        {metrics.map(metric => (
          <HrefLink
            data-page-transition="fade"
            key={metric}
            href={leaderboardHref({ ...search, metric })}
            className={option(search.metric === metric)}
            aria-current={metric === search.metric ? "page" : undefined}
          >
            {t(`metrics.${metric}`)}
          </HrefLink>
        ))}
      </nav>
      <nav aria-label={t("period")} className="flex flex-wrap gap-1">
        {FORUM_FEED_TOP_WINDOWS.map(period => (
          <HrefLink
            data-page-transition="fade"
            key={period}
            href={leaderboardHref({ ...search, period })}
            className={option(search.period === period)}
            aria-current={period === search.period ? "page" : undefined}
          >
            {t(`periods.${period}`)}
          </HrefLink>
        ))}
      </nav>
      <Ranking {...search} />
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t(`about.${search.metric}`)}
      </p>
    </div>
  );
};
export default Leaderboards;
