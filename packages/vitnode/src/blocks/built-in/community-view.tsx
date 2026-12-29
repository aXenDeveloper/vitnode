import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { useCachedSessionUser } from "@/components/tiptap/use-cached-session-user";
import { userProfileHref } from "@/components/user-profile-href";
import {
  readRecent,
  rememberRecent,
  subscribeRecent,
} from "@/tanstack/content/recent";
import { fetcher } from "@/tanstack/fetcher";
import { RouteMessages } from "@/tanstack/i18n/route-messages";

import { widgetFrame, widgetPanel } from "./styles";

interface Props {
  kind:
    | "online"
    | "recent-members"
    | "staff-online"
    | "role-legend"
    | "community-stats"
    | "recent-activity"
    | "recently-viewed";
  data: {
    title?: string | null;
    limit?: number | null;
    types?: string | null;
    roles?: string | null;
    hours?: string | null;
  };
}
const namespaces = ["core.communityWidgets"] as const;
const safeColor = (value: string | null) =>
  value && /^#?[\da-f]{6}$/i.test(value)
    ? "#" + value.replace(/^#/, "")
    : undefined;
const isLocal = (href: string | null): href is string =>
  Boolean(
    href?.startsWith("/") && !href.startsWith("//") && !/[\\\s]/.test(href),
  );

const Panel = ({ kind, data }: Props) => {
  const t = useTranslations("core.communityWidgets");
  const lang = useLocale();
  const reader = useCachedSessionUser(user => String(user?.id ?? "guest"));
  const heading = data.title?.trim();
  const limit = Math.min(data.limit ?? 6, 20);
  const hours = data.hours === "24" ? 24 : data.hours === "72" ? 72 : 48;
  const rows = React.useSyncExternalStore(
    subscribeRecent,
    () => readRecent(reader),
    () => readRecent(""),
  );
  const legend = kind === "role-legend";
  const team = kind === "staff-online";
  const roles = (data.roles ?? "")
    .split(",")
    .map(value => Number(value.trim()))
    .filter(
      value => Number.isSafeInteger(value) && value > 0 && value <= 2147483647,
    )
    .slice(0, 25);
  const people =
    kind === "online" || team || kind === "recent-members" || legend;
  const filter = {
    hours: kind === "recent-members" ? hours : 0,
    legend,
    roles,
  } as const;
  const history = kind === "recently-viewed";
  const memberQuery = useQuery({
    enabled: people && (!team || roles.length > 0),
    queryKey: ["community", "people", lang, filter],
    queryFn: async ({ signal }) => {
      const result = await fetcher({
        plugin: "@vitnode/core",
        method: "post",
        module: "users",
        path: "/community/people",
        args: { body: filter },
        options: { signal },
      });
      if (!result.ok) throw new Error("Community members unavailable");
      return await result.json();
    },
    staleTime: 30000,
    refetchInterval: legend ? false : 60000,
    retry: 1,
  });
  const items = history ? rows : [];
  const types = data.types ?? "";
  const contentQuery = useQuery({
    enabled: !people && (!history || items.length > 0),
    queryKey: ["community", "content", reader, lang, kind, types, items],
    queryFn: async ({ signal }) => {
      if (people) throw new Error("Expected a content widget");
      const result = await fetcher({
        plugin: "@vitnode/core",
        method: "post",
        module: "users",
        path: "/community/content",
        args: { body: { mode: kind, lang, types, items } },
        options: { signal },
      });
      if (!result.ok) throw new Error("Community content unavailable");
      return await result.json();
    },
    staleTime: 30000,
    refetchInterval: history ? false : 60000,
    retry: 1,
  });
  const query = people ? memberQuery : contentQuery;
  const members = memberQuery.data?.people.slice(0, limit) ?? [];
  const labels = memberQuery.data?.roles ?? [];
  const links =
    contentQuery.data?.links
      .filter(link => isLocal(link.url))
      .slice(0, limit) ?? [];
  const empty = (
    <p className="text-muted-foreground text-sm">
      {t(history ? "history" : "empty")}
    </p>
  );
  const body = () => {
    if (team && !roles.length) return empty;
    if (history && !items.length) return empty;
    if (query.isError)
      return (
        <div role="alert" className="text-sm">
          {t("error")}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              void query.refetch();
            }}
          >
            {t("retry")}
          </button>
        </div>
      );
    if (query.isPending)
      return (
        <p role="status" className="text-muted-foreground text-sm">
          {t("loading")}
        </p>
      );
    if (legend)
      return labels.length ? (
        <ul className="flex flex-wrap gap-2">
          {labels.map(role => (
            <li
              key={role.id}
              className="bg-muted inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm"
            >
              <span
                aria-hidden
                className="bg-muted-foreground size-2.5 rounded-full"
                style={{ backgroundColor: safeColor(role.color) }}
              />
              {role.names.find(label => label.languageCode === lang)?.name ??
                role.names[0]?.name ??
                String(role.id)}
            </li>
          ))}
        </ul>
      ) : (
        empty
      );
    if (people)
      return members.length ? (
        <ul className="grid gap-1 @xl:grid-cols-2">
          {members.map(({ person, online }) => (
            <li key={person.id}>
              <a
                href={userProfileHref(person.nameCode)}
                className="hover:bg-muted focus-visible:ring-ring flex min-h-11 items-center gap-3 rounded-lg px-1 py-1 text-sm focus-visible:ring-2"
              >
                <span className="relative shrink-0">
                  <Avatar user={person} size={32} className="rounded-full" />
                  {online ? (
                    <span
                      aria-hidden
                      className="ring-card absolute end-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2"
                    />
                  ) : null}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {person.fullName ?? person.name}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {person.role.name?.find(
                      label => label.languageCode === lang,
                    )?.name ?? person.role.name?.[0]?.name}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        empty
      );
    if (kind === "community-stats")
      return (
        <dl className="grid gap-4 @xs:grid-cols-2">
          {(["members", "posts"] as const).map(key => (
            <div key={key} className="flex flex-col-reverse gap-1">
              <dt className="text-muted-foreground text-xs">{t(key)}</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {(key === "members"
                  ? contentQuery.data?.members
                  : contentQuery.data?.total
                )?.toLocaleString(lang)}
              </dd>
            </div>
          ))}
        </dl>
      );
    return links.length ? (
      <ul className="divide-border divide-y">
        {links.map(link => (
          <li key={link.itemType + ":" + link.itemId}>
            <a
              className="hover:text-primary flex min-h-11 items-center py-2 text-sm font-medium hover:underline"
              href={link.url ?? undefined}
            >
              {link.title.trim() || t("untitled")}
            </a>
          </li>
        ))}
      </ul>
    ) : (
      empty
    );
  };
  return (
    <div className={widgetFrame}>
      <section className={widgetPanel}>
        <h2 className="mb-3 text-base font-semibold">
          {heading?.length ? heading : t(kind, { hours })}
        </h2>
        {body()}
        {history && items.length ? (
          <button
            type="button"
            className="text-muted-foreground mt-3 min-h-9 text-xs underline"
            onClick={() => rememberRecent(reader, null)}
          >
            {t("clear")}
          </button>
        ) : null}
      </section>
    </div>
  );
};
const CommunityView = (props: Props) => (
  <RouteMessages namespaces={namespaces}>
    <Panel {...props} />
  </RouteMessages>
);
export default CommunityView;
