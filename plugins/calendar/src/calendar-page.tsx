import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { manifest } from "./manifest.gen";
import { iCalendar, wallTime, weekly } from "./time";

const base = { plugin: manifest.id, module: "events" } as const;

const loadMonth = async (month: string) => {
  const res = await fetcher({
    ...base,
    method: "get",
    path: "/",
    args: { query: { month } },
  });
  if (res.status !== 200) throw new Error("Calendar unavailable");

  return await res.json();
};

type Item = Awaited<ReturnType<typeof loadMonth>>["items"][number];

const download = (event: Item) => {
  const url = URL.createObjectURL(
    new Blob([iCalendar(event, window.location.host)], {
      type: "text/calendar;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `event-${event.id}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const input = "border-input bg-background mt-1 w-full rounded-md border p-2";

const Editor = ({
  close,
  event,
  done,
  zone,
}: {
  close: () => void;
  event: Item | null;
  done: (date: Date) => void;
  zone: string;
}) => {
  const t = useTranslations("@vitnode/calendar");
  const [pending, setPending] = useState(false);

  const save = async (form: FormData) => {
    const read = (key: string) => {
      const value = form.get(key);

      return typeof value === "string" ? value.trim() : "";
    };
    setPending(true);
    try {
      const body = {
        title: read("title"),
        detail: read("detail"),
        place: read("place"),
        start: read("start"),
        zone: read("zone"),
        minutes: Number(read("minutes")),
        weeks: event ? 1 : Number(read("weeks")),
        edit: event
          ? {
              id: event.id,
              revision: event.revision,
              cancelled: form.has("cancelled"),
            }
          : null,
      };
      const [date] = weekly(body.start, body.zone, body.weeks);
      const res = await fetcher({
        ...base,
        method: "post",
        path: "/save",
        args: { body },
      });
      if (res.status === 409) {
        toast.error(t("conflict"));
      } else if (res.status !== 200 || !date) {
        toast.error(t("failed"));
      } else {
        done(date);
      }
    } catch (error) {
      toast.error(t(error instanceof RangeError ? "bad_time" : "failed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      className="bg-card grid gap-4 rounded-xl border p-5 text-sm sm:grid-cols-2"
      method="post"
      onSubmit={e => {
        e.preventDefault();
        if (!pending) void save(new FormData(e.currentTarget));
      }}
    >
      <h2 className="text-lg font-semibold sm:col-span-2">
        {t(event ? "edit" : "new")}
      </h2>
      <label>
        {t("name")}
        <input
          className={input}
          defaultValue={event?.title}
          maxLength={140}
          name="title"
          required
        />
      </label>
      <label>
        {t("place")}
        <input
          className={input}
          defaultValue={event?.place}
          maxLength={180}
          name="place"
        />
      </label>
      <label>
        {t("starts")}
        <input
          className={input}
          defaultValue={
            event ? wallTime(new Date(event.starts), event.zone) : undefined
          }
          name="start"
          required
          type="datetime-local"
        />
      </label>
      <label>
        {t("zone")}
        <input
          className={input}
          defaultValue={event?.zone ?? zone}
          name="zone"
          placeholder="Europe/Warsaw"
          required
        />
      </label>
      <label>
        {t("minutes")}
        <input
          className={input}
          defaultValue={event?.minutes ?? 60}
          max={1440}
          min={1}
          name="minutes"
          required
          type="number"
        />
      </label>
      {event ? (
        <label className="flex items-center gap-2">
          <input
            defaultChecked={event.cancelled}
            name="cancelled"
            type="checkbox"
          />
          {t("cancelled")}
        </label>
      ) : (
        <label>
          {t("weeks")}
          <input
            className={input}
            defaultValue={1}
            max={12}
            min={1}
            name="weeks"
            required
            type="number"
          />
        </label>
      )}
      <label className="sm:col-span-2">
        {t("detail")}
        <textarea
          className={input}
          defaultValue={event?.detail}
          maxLength={3000}
          name="detail"
        />
      </label>
      <div className="flex gap-2">
        <Button isLoading={pending} type="submit">
          {t("save")}
        </Button>
        <Button
          disabled={pending}
          onClick={close}
          type="button"
          variant="outline"
        >
          {t("back")}
        </Button>
      </div>
    </form>
  );
};

const subscribe = () => () => undefined;

const CalendarPage = () => {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const t = useTranslations("@vitnode/calendar");

  return ready ? <ViewerCalendar /> : <p role="status">{t("loading")}</p>;
};

const ViewerCalendar = () => {
  const locale = useLocale();
  const t = useTranslations("@vitnode/calendar");
  const session = useSessionQuery();
  const [zone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [month, setMonth] = useState(() =>
    wallTime(new Date(), zone).slice(0, 7),
  );
  const [day, setDay] = useState("");
  const [grid, setGrid] = useState(true);
  const [editing, setEditing] = useState<Item | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const { data, isError, refetch } = useQuery({
    queryKey: [manifest.id, month, session.data?.user?.id ?? null],
    queryFn: async () => await loadMonth(month),
    enabled: !session.isPending,
  });
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const monthLabel = first.toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const groups = new Map<string, Item[]>();
  for (const item of data?.items ?? []) {
    const date = wallTime(new Date(item.starts), zone).slice(0, 10);
    if (date.startsWith(month))
      groups.set(date, [...(groups.get(date) ?? []), item]);
  }
  const visible = day ? (groups.get(day) ?? []) : [...groups.values()].flat();

  const move = (next: string) => {
    setDay("");
    setEditing(undefined);
    if (/^20\d\d-/.test(next)) setMonth(next);
  };
  const shift = (by: number) => {
    const date = new Date(first);
    date.setUTCMonth(date.getUTCMonth() + by);
    move(date.toISOString().slice(0, 7));
  };

  const rsvp = async (item: Item) => {
    setBusy(true);
    try {
      const res = await fetcher({
        ...base,
        method: "post",
        path: "/rsvp",
        args: {
          body: { id: item.id, revision: item.revision, going: !item.going },
        },
      });
      if (res.status !== 200)
        toast.error(t(res.status === 409 ? "conflict" : "failed"));
      await refetch();
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">
            {t("desc")} · {zone}
          </p>
        </div>
        {data?.create && editing === undefined ? (
          <Button onClick={() => setEditing(null)}>{t("new")}</Button>
        ) : null}
      </header>
      {editing !== undefined ? (
        <Editor
          close={() => setEditing(undefined)}
          done={date => {
            const next = wallTime(date, zone).slice(0, 7);
            move(next);
            if (next === month) void refetch();
            toast.success(t("saved"));
          }}
          event={editing}
          zone={zone}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Button
                aria-label={t("prev")}
                onClick={() => shift(-1)}
                variant="outline"
              >
                ‹
              </Button>
              <h2 aria-live="polite" className="font-medium">
                {monthLabel}
              </h2>
              <Button
                aria-label={t("next")}
                onClick={() => shift(1)}
                variant="outline"
              >
                ›
              </Button>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => move(wallTime(new Date(), zone).slice(0, 7))}
                variant="ghost"
              >
                {t("today")}
              </Button>
              <Button
                onClick={() => {
                  setDay("");
                  setGrid(!grid);
                }}
                variant="secondary"
              >
                {t(grid ? "agenda" : "month")}
              </Button>
            </div>
          </div>
          {isError ? (
            <Button onClick={() => void refetch()}>{t("retry")}</Button>
          ) : null}
          {grid ? (
            <div className="bg-card grid grid-cols-7 overflow-hidden rounded-xl border">
              {Array.from({ length: 7 }, (_, i) => (
                <span
                  className="text-muted-foreground py-2 text-center text-xs"
                  key={i}
                >
                  {new Date(Date.UTC(2024, 0, i + 1)).toLocaleDateString(
                    locale,
                    { weekday: "short", timeZone: "UTC" },
                  )}
                </span>
              ))}
              {Array.from({ length: last.getUTCDate() }, (_, i) => {
                const date = `${month}-${String(i + 1).padStart(2, "0")}`;
                const entries = groups.get(date) ?? [];
                return (
                  <button
                    aria-pressed={day === date}
                    className="hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground flex min-h-14 flex-col items-center gap-1 border-t p-2 text-sm sm:min-h-20 sm:items-start"
                    key={date}
                    onClick={() => setDay(day === date ? "" : date)}
                    style={
                      i === 0 ? { gridColumnStart: offset + 1 } : undefined
                    }
                    type="button"
                  >
                    {i + 1}
                    {entries.length ? (
                      <span className="bg-secondary text-secondary-foreground max-w-full truncate rounded px-1 text-xs">
                        {entries.length}{" "}
                        <span className="hidden sm:inline">
                          {entries[0]?.title}
                        </span>
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          {data?.truncated ? <p>{t("limit")}</p> : null}
          {!data && !isError ? <p role="status">{t("loading")}</p> : null}
          {day ? (
            <Button onClick={() => setDay("")} variant="outline">
              {t("all")}
            </Button>
          ) : null}
          {data && !visible.length ? (
            <p className="text-muted-foreground py-8 text-center">
              {t("empty")}
            </p>
          ) : null}
          {visible.map(item => (
            <article
              className="bg-card grid gap-3 rounded-xl border p-5"
              key={item.id}
            >
              <time
                className="text-muted-foreground text-sm"
                dateTime={item.starts}
              >
                {new Date(item.starts).toLocaleString(locale, {
                  dateStyle: "long",
                  timeStyle: "short",
                  timeZone: zone,
                })}{" "}
                · {item.minutes} min
              </time>
              <h3 className="text-lg font-semibold break-words">
                {item.cancelled ? t("cancelled") + " · " : ""}
                {item.title}
              </h3>
              {item.place ? <p className="break-words">{item.place}</p> : null}
              {item.detail ? (
                <p className="break-words whitespace-pre-wrap">{item.detail}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <span className="me-auto text-sm">
                  {t("going", { total: item.total })}
                </span>
                {item.edit ? (
                  <Button onClick={() => setEditing(item)} variant="outline">
                    {t("edit")}
                  </Button>
                ) : null}
                {!item.cancelled ? (
                  <Button onClick={() => download(item)} variant="secondary">
                    iCal
                  </Button>
                ) : null}
                {item.going ||
                (data?.attend &&
                  !item.cancelled &&
                  Date.parse(item.starts) > openedAt) ? (
                  <Button disabled={busy} onClick={() => void rsvp(item)}>
                    {t(item.going ? "leave" : "join")}
                  </Button>
                ) : null}
              </div>
            </article>
          ))}
        </>
      )}
    </div>
  );
};

export default CalendarPage;
