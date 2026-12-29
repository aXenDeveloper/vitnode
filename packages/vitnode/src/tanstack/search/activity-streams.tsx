import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchFeedContent } from "@/views/search/search-feed-content";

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

export function ActivityStreams() {
  const session = useSessionQuery();
  const hydrated = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const viewer = hydrated ? String(session.data?.user?.id ?? "") : "";

  return <MemberStreams key={viewer} viewer={viewer} />;
}

function MemberStreams({ viewer }: { viewer: string }) {
  const locale = useLocale();
  const t = useTranslations("core.search.streams");
  const storageKey = "vitnode.streams.v1." + viewer;
  const [saved, setSaved] = React.useState(() =>
    viewer ? readStreams(storageKey) : { items: [] as Stream[], preferred: "" },
  );
  const initial =
    saved.items.find(item => item.name === saved.preferred) ?? emptyStream;
  const [draft, setDraft] = React.useState(initial);
  const [active, setActive] = React.useState(initial);
  const [error, setError] = React.useState(false);
  const [now] = React.useState(() => Date.now());

  const choose = (stream: Stream) => {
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
  const scopes = viewer
    ? (["all", "recent", "mine", "following"] as const)
    : (["all", "recent"] as const);
  const params = streamParams(active, viewer, now);

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1 md:flex-col">
            {scopes.map(scope => (
              <Button
                key={scope}
                className="justify-start"
                variant={
                  active.scope === scope && !active.name ? "secondary" : "ghost"
                }
                onClick={() => choose({ ...emptyStream, scope })}
              >
                {t(scope)}
              </Button>
            ))}
          </div>
          {saved.items.length > 0 && (
            <section className="space-y-1 border-t pt-3">
              <h2 className="text-muted-foreground text-xs">{t("saved")}</h2>
              {saved.items.map(item => (
                <div key={item.name} className="flex flex-wrap gap-1">
                  <Button
                    variant={active.name === item.name ? "secondary" : "ghost"}
                    className="w-full justify-start"
                    onClick={() => choose(item)}
                  >
                    <span className="truncate">
                      {saved.preferred === item.name && "★ "}
                      {item.name}
                    </span>
                  </Button>
                  {active.name === item.name && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() =>
                          persist(
                            saved.items,
                            saved.preferred === item.name ? "" : item.name,
                          )
                        }
                      >
                        {t("defaults")}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          persist(
                            saved.items.filter(row => row.name !== item.name),
                            saved.preferred === item.name
                              ? ""
                              : saved.preferred,
                          );
                          choose(emptyStream);
                        }}
                      >
                        {t("remove")}
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </section>
          )}
          {error && <p role="alert">{t("storageError")}</p>}
        </aside>
        <section className="min-w-0 space-y-4">
          <details className="bg-card rounded-xl border p-4">
            <summary className="cursor-pointer font-medium">
              {t("custom")}
            </summary>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={event => {
                event.preventDefault();
                if (!invalid) choose(draft);
              }}
            >
              {(["search", "tags", "types", "from", "to"] as const).map(
                field => (
                  <label key={field} className="space-y-1 text-sm">
                    {t(field)}
                    <Input
                      type={
                        field === "from" || field === "to" ? "date" : "text"
                      }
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
                ),
              )}
              <label className="grid gap-1 text-sm">
                {t("sort")}
                <select
                  className="bg-background rounded-md border p-2"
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
                <label className="space-y-1 text-sm">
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
                    {t("save")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => choose(emptyStream)}
                >
                  {t("reset")}
                </Button>
              </div>
            </form>
          </details>
          <SearchFeedContent
            queryOptions={feedQueryOptions({ locale, params })}
            variant="timeline"
          />
        </section>
      </div>
    </main>
  );
}
