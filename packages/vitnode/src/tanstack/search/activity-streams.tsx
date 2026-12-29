import {
  ArrowClockwiseIcon,
  BookmarkSimpleIcon,
  CheckIcon,
  FunnelSimpleIcon,
  StarIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSearchTypeRenderer } from "@/views/search/registry";
import { SearchFeedList } from "@/views/search/search-feed-content";
import { StreamCard } from "@/views/search/stream-card";

import { useSessionQuery } from "../auth/session-query";
import { useLocale } from "../i18n/locale";
import {
  emptyStream,
  savedStreams,
  streamParams,
  type Stream,
} from "./activity-filter";
import { feedQueryOptions } from "./feed";

const subscribe = () => () => undefined;

function readStreams(key: string) {
  try {
    const saved = savedStreams.safeParse(
      JSON.parse(localStorage.getItem(key) ?? "null"),
    );
    if (saved.success) return saved.data;
  } catch {
    // Browsers can disallow device storage.
  }

  return { items: [] as Stream[], preferred: "" };
}

export function ActivityStreams({ title }: { title: string }) {
  const session = useSessionQuery();
  const hydrated = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const viewer = String(session.data?.user?.id ?? "");

  return (
    <MemberStreams
      key={viewer && hydrated ? viewer : "initial"}
      restore={hydrated}
      title={title}
      viewer={viewer}
    />
  );
}

function MemberStreams({
  restore,
  title,
  viewer,
}: {
  restore: boolean;
  title: string;
  viewer: string;
}) {
  const locale = useLocale();
  const t = useTranslations("core.search.streams");
  const storageKey = "vitnode.streams.v1." + viewer;
  const [saved, setSaved] = React.useState(() =>
    viewer && restore
      ? readStreams(storageKey)
      : { items: [] as Stream[], preferred: "" },
  );
  const initial =
    saved.items.find(item => item.name === saved.preferred) ?? emptyStream;
  const [draft, setDraft] = React.useState(initial);
  const [active, setActive] = React.useState(initial);
  const [error, setError] = React.useState(false);
  const [now] = React.useState(() => Date.now());

  const [editing, setEditing] = React.useState(false);

  const choose = (stream: Stream) => {
    setEditing(false);
    setDraft(stream);
    setActive(stream);
  };

  const persist = (items: Stream[], preferred: string) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ items, preferred }));
      setSaved({ items, preferred });
      setError(false);
    } catch {
      setError(true);
    }
  };
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  const name = draft.name.trim();
  const remaining = saved.items.filter(item => item.name !== name);
  const scopes: Stream["scope"][] = viewer
    ? ["all", "recent", "mine", "following"]
    : ["all", "recent"];
  const params = streamParams(active, viewer, now);
  const query = useInfiniteQuery(feedQueryOptions({ locale, params }));
  const selected = saved.items.find(item => item.name === active.name);
  const filtered = Boolean(
    active.search ||
    active.tags ||
    active.types ||
    active.from ||
    active.to ||
    active.sort === "oldest",
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 px-2 pt-3 pb-24 wrap-anywhere sm:gap-4 sm:px-4 sm:pt-6">
      <header className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {title}
        </h1>
        {saved.items.length > 0 && (
          <select
            aria-label={t("saved")}
            className="bg-background text-foreground min-h-11 max-w-full rounded-lg border px-2 text-base sm:max-w-xs sm:text-sm"
            onChange={event =>
              choose(
                saved.items.find(item => item.name === event.target.value) ??
                  emptyStream,
              )
            }
            value={selected?.name ?? ""}
          >
            <option value="">{t("saved")}</option>
            {saved.items.map(item => (
              <option key={item.name} value={item.name}>
                {saved.preferred === item.name ? "★ " : ""}
                {item.name}
              </option>
            ))}
          </select>
        )}
      </header>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-center gap-1 sm:flex-wrap">
          <select
            aria-label={t("title")}
            className="bg-background text-foreground min-h-11 min-w-0 flex-1 rounded-lg border px-2 text-base sm:hidden"
            onChange={event => {
              const scope = scopes.find(value => value === event.target.value);
              if (scope) choose({ ...emptyStream, scope });
            }}
            value={active.scope}
          >
            {scopes.map(scope => (
              <option key={scope} value={scope}>
                {t(scope)}
              </option>
            ))}
          </select>
          <div className="hidden flex-wrap gap-1 sm:flex">
            {scopes.map(scope => (
              <Button
                aria-pressed={active.scope === scope}
                key={scope}
                variant={active.scope === scope ? "secondary" : "ghost"}
                onClick={() => choose({ ...emptyStream, scope })}
              >
                {t(scope)}
              </Button>
            ))}
          </div>
          <Button
            aria-controls="stream-filters"
            aria-expanded={editing}
            className="ms-auto min-h-11"
            onClick={() => setEditing(!editing)}
            variant={filtered || editing ? "secondary" : "ghost"}
          >
            <FunnelSimpleIcon aria-hidden />
            {t("custom")}
          </Button>
        </div>
        {selected && (
          <div className="flex flex-wrap gap-1">
            <Button
              aria-pressed={saved.preferred === selected.name}
              variant="outline"
              onClick={() =>
                persist(
                  saved.items,
                  saved.preferred === selected.name ? "" : selected.name,
                )
              }
            >
              <StarIcon
                aria-hidden
                weight={saved.preferred === selected.name ? "fill" : "duotone"}
              />
              {t("defaults")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                persist(
                  saved.items.filter(row => row.name !== selected.name),
                  saved.preferred === selected.name ? "" : saved.preferred,
                );
                choose(emptyStream);
              }}
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("remove")}
            </Button>
          </div>
        )}
        {error && <p role="alert">{t("storageError")}</p>}
        <div id="stream-filters" hidden={!editing}>
          <form
            className="bg-card text-card-foreground grid grid-cols-1 gap-3 rounded-xl border p-4 sm:grid-cols-2"
            onSubmit={event => {
              event.preventDefault();
              if (!invalid) choose({ ...draft, name: "" });
            }}
          >
            {(["search", "tags", "types", "from", "to"] as const).map(field => (
              <label key={field} className="grid min-w-0 gap-1 text-sm">
                {t(field)}
                <Input
                  type={field === "from" || field === "to" ? "date" : "text"}
                  maxLength={field === "search" ? 200 : 512}
                  value={draft[field]}
                  onChange={event =>
                    setDraft({
                      ...draft,
                      [field]: event.target.value,
                      scope:
                        field === "from" && draft.scope === "recent"
                          ? "all"
                          : draft.scope,
                    })
                  }
                />
              </label>
            ))}
            <label className="grid min-w-0 gap-1 text-sm">
              {t("sort")}
              <select
                className="bg-background text-foreground rounded-md border p-2 text-base sm:text-sm"
                value={draft.sort}
                onChange={e =>
                  setDraft({
                    ...draft,
                    sort: e.target.value === "oldest" ? "oldest" : "newest",
                  })
                }
              >
                <option value="newest">{t("newest")}</option>
                <option value="oldest">{t("oldest")}</option>
              </select>
            </label>
            {viewer && (
              <label className="grid min-w-0 gap-1 text-sm">
                {t("name")}
                <Input
                  value={draft.name}
                  maxLength={48}
                  onChange={e => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
            )}
            {invalid && <p role="alert">{t("invalid")}</p>}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" disabled={invalid}>
                <CheckIcon aria-hidden />
                {t("apply")}
              </Button>
              {viewer && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!name || invalid || remaining.length >= 20}
                  onClick={() => {
                    const item = { ...draft, name };
                    persist([...remaining, item], saved.preferred);
                    choose(item);
                  }}
                >
                  <BookmarkSimpleIcon aria-hidden weight="duotone" />
                  {t("save")}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => choose(emptyStream)}
              >
                <ArrowClockwiseIcon aria-hidden />
                {t("reset")}
              </Button>
            </div>
          </form>
        </div>
      </div>
      <SearchFeedList
        activityLabel={title}
        highlight={params.search}
        query={query}
        renderCard={StreamCard}
        renderMarker={item => {
          const { icon: Icon } = getSearchTypeRenderer(
            item.itemType,
            item.metadata,
          );

          return <Icon className="size-4 sm:size-5" weight="duotone" />;
        }}
      />
    </div>
  );
}
