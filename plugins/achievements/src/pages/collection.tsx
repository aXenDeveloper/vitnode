import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { CheckCircleIcon } from "@phosphor-icons/react/ssr";
import { queryOptions } from "@tanstack/react-query";
import { LOADER_DATA_QUERY_META } from "@vitnode/core/lib/query-client";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useLocale } from "@vitnode/core/tanstack/i18n";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import { useTranslations } from "use-intl";

import type { CollectionData } from "@/contract";

import { manifest } from "@/manifest.gen";

import { BadgeArtwork, label } from "./badge";

export const route = defineAuthenticatedRoute<CollectionData>({
  load: async ({ context: { auth, queryClient } }) =>
    await queryClient.query(
      queryOptions({
        queryKey: [manifest.id, "mine", auth.user.id],
        meta: LOADER_DATA_QUERY_META,
        staleTime: 0,
        queryFn: async () => {
          const response = await fetcher({
            plugin: manifest.id,
            module: "badges",
            method: "get",
            path: "/mine",
          });
          if (response.status !== 200) throw new Error("Cannot load badges");
          return await response.json();
        },
      }),
    ),
  head: ({ t }) => ({
    title: t("@vitnode/achievements.title"),
    robots: "noindex, nofollow",
  }),
});

const Collection = ({
  loaderData: { badges, xp, level, levelXp, nextLevelXp },
}: PluginRoutePageProps<CollectionData>) => {
  const locale = useLocale();
  const t = useTranslations("@vitnode/achievements");
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {t("title")}
          </h1>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            {t("description")}
          </p>
        </div>
        <p className="bg-muted rounded-full px-3 py-1 text-sm font-medium">
          {t("total", {
            earned: badges.filter(b => b.earnedAt).length,
            total: badges.length,
          })}
        </p>
      </header>
      <section
        className="bg-card flex flex-col gap-3 rounded-2xl border p-5"
        aria-label={t("level", { level })}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{t("level", { level })}</h2>
          <span className="font-semibold tabular-nums">{t("xp", { xp })}</span>
        </div>
        <progress
          className="accent-primary h-2 w-full"
          aria-label={t("levelProgress", { level: level + 1 })}
          value={levelXp}
          max={levelXp + nextLevelXp}
        />
        <p className="text-muted-foreground text-sm">
          {t("remaining", { xp: nextLevelXp, level: level + 1 })}
        </p>
      </section>
      {badges.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {badges.map(b => {
            const title = label(b.title, locale);
            return (
              <li
                className="bg-card flex flex-col items-start gap-4 rounded-2xl border p-5"
                key={b.id}
              >
                <div className="flex w-full items-center justify-between gap-3">
                  <div
                    className={
                      b.earnedAt
                        ? "bg-primary text-primary-foreground rounded-2xl p-3"
                        : "bg-muted text-muted-foreground rounded-2xl p-3"
                    }
                  >
                    <BadgeArtwork name={b.icon} size={38} />
                  </div>
                  <span className="bg-muted rounded-full px-3 py-1 text-sm font-medium tabular-nums">
                    {t("xp", { xp: b.xp })}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-1">
                  <h2 className="text-lg font-semibold text-balance">
                    {title}
                  </h2>
                  <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                    {label(b.description, locale)}
                  </p>
                </div>
                {b.earnedAt ? (
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <CheckCircleIcon aria-hidden weight="duotone" size={20} />
                    {t("earned", { date: date.format(new Date(b.earnedAt)) })}
                  </div>
                ) : (
                  <div className="flex w-full items-center gap-3">
                    <progress
                      aria-label={title}
                      className="accent-primary h-2 min-w-0 flex-1"
                      max={b.goal}
                      value={b.count}
                    />
                    <span className="text-muted-foreground text-sm tabular-nums">
                      {t("progress", { count: b.count, goal: b.goal })}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
export default Collection;
