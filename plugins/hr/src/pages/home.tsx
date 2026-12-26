import {
  UsersThreeIcon,
  CalendarDotsIcon,
  BellIcon,
  SunIcon,
  MoonIcon,
  WarningCircleIcon,
  CheckIcon,
  ArrowRightIcon,
  TrayIcon,
  ArrowsLeftRightIcon,
  CheckCircleIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardPanel,
  CardTitle,
  CardAction,
  CardIcon,
  CardFooter,
} from "@vitnode/core/components/ui/card";
import { Empty, EmptyTitle } from "@vitnode/core/components/ui/empty";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { useLocale } from "use-intl";

import { add, monthOf, night, local } from "../calendar";
import { coverage, required } from "../schedule";
import {
  type Panel,
  useText,
  useClock,
  displayDate,
  PersonAvatar,
  PersonName,
} from "./shared";
export const Home = ({ s, w, m, month, go, manage, run }: Panel) => {
  const t = useText(),
    locale = useLocale(),
    date = monthOf(s.today) === month ? s.today : month + "-01";
  const blockedIds = new Set(s.blocked);
  const list = m.live.filter(x => !blockedIds.has(x.id));
  const duties = list
    .filter(x => x.person === s.actor.person && x.date >= date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const pending = s.leaves
    .filter(l => ["cancel", "pending", "second"].includes(l.status))
    .sort((a, b) => a.due.localeCompare(b.due));
  const timestamp = useClock();
  const clock = local(s.settings.zone, new Date(timestamp)).slice(11);
  const yesterday = add(date, -1);
  const overnight =
    date === s.today
      ? required(w, yesterday).filter(x => night(x) && clock < x.end)
      : [];
  const previous = list.filter(
    x => x.date === yesterday && night(x) && clock < x.end,
  );

  const cards = (
    m.versions[w.id]
      ? [
          ...overnight
            .filter(() => previous.length > 0)
            .map(x => ({ ...x, date: yesterday })),
          ...required(w, date).map(x => ({ ...x, date })),
        ]
      : []
  ).map(x => {
    const slot = { ...x, id: "", person: "", ward: w.id };
    const now =
      date === s.today &&
      (x.date === yesterday ||
        (x.start <= clock && (night(x) || x.end > clock)));
    return {
      ...slot,
      now,
      qualifiedTarget: slot.qualified,
      ...coverage(slot, s.people, list, s.settings.zone),
    };
  });

  const byId = new Map(s.people.map(p => [p.id, p.name]));
  const waiting = new Set(
    list.filter(x => !x.ack && x.date >= date).map(x => x.person),
  );
  const offers = m.offers.filter(
    o =>
      ["ready", "asked"].includes(o.status) &&
      Date.parse(o.deadline) > timestamp,
  );
  const gaps = cards.filter(x => x.gap && manage);
  const count = pending.length + offers.length + gaps.length;
  const onDuty = [
    ...(date === s.today ? previous : []),
    ...list.filter(a => a.date === date),
  ].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
  );
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {manage
            ? t("Obsada", "Coverage")
            : t("Najbliższe dyżury", "Upcoming shifts")}
        </h2>
        <span className="text-muted-foreground flex items-center gap-2 capitalize">
          <CalendarDotsIcon aria-hidden weight="duotone" size={18} />
          {new Date(date + "T12:00Z").toLocaleDateString(locale, {
            weekday: "long",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          })}
        </span>
      </header>
      {!m.versions[w.id] && (
        <p className="text-muted-foreground">
          {t("Brak opublikowanego grafiku", "No published roster")}
        </p>
      )}
      <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
        {manage
          ? cards.map(x => {
              const Icon = night(x) ? MoonIcon : SunIcon;
              const label = night(x) ? t("Noc", "Night") : t("Dzień", "Day");
              const slots = Math.min(x.minimum, 16);
              return (
                <Card key={x.date + x.code} size="sm">
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          night(x)
                            ? "bg-primary/10 text-primary rounded-lg p-2"
                            : "bg-warn-soft text-warn rounded-lg p-2"
                        }
                      >
                        <Icon size={20} weight="duotone" aria-hidden />
                      </span>
                      <div className="flex-1">
                        <strong className="font-semibold">
                          {label} · {x.code}
                        </strong>
                        <div className="text-muted-foreground tabular-nums">
                          {x.start} – {x.end}
                        </div>
                      </div>
                      {x.now && (
                        <Badge variant="success" live>
                          {t("Teraz", "Now")}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1 text-2xl font-semibold tracking-tight">
                        <SlidingNumber value={x.total} />
                        <span className="text-muted-foreground text-base font-medium">
                          / {x.minimum}
                        </span>
                      </div>
                      <Badge variant={x.gap ? "warning" : "success"}>
                        {x.qualified < x.qualifiedTarget
                          ? t("Brak kwalifikacji", "Missing skill") +
                            " · " +
                            x.skill
                          : x.gap
                            ? t("Brakuje", "Shortfall") +
                              " · " +
                              String(x.minimum - x.total)
                            : t("Pełna obsada", "Fully staffed")}
                      </Badge>
                    </div>
                    {slots > 0 && (
                      <div aria-hidden className="flex gap-1">
                        {Array.from({ length: slots }, (_, i) => i + 1).map(
                          n => (
                            <span
                              key={n}
                              className={
                                "h-1.5 flex-1 rounded-full " +
                                (n * x.minimum <= x.total * slots
                                  ? x.gap
                                    ? "bg-warn"
                                    : "bg-success"
                                  : "bg-muted")
                              }
                            />
                          ),
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          : duties.slice(0, 2).map(x => {
              const Icon = night(x) ? MoonIcon : SunIcon;
              return (
                <Card key={x.id}>
                  <CardContent className="flex flex-col gap-3">
                    <span className="flex items-center gap-2 font-medium capitalize">
                      <Icon
                        className="text-primary"
                        aria-hidden
                        size={20}
                        weight="duotone"
                      />
                      {displayDate(x.date, locale)}
                    </span>
                    <strong className="text-xl tabular-nums">
                      {x.start} – {x.end}
                    </strong>
                    {x.ack ? (
                      <Badge variant="success">
                        {t("Potwierdzono", "Acknowledged")}
                      </Badge>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => run({ type: "ack", id: x.id })}
                      >
                        <CheckIcon aria-hidden />
                        {t("Potwierdź odczyt", "Acknowledge")}
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
        {!manage && (
          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center gap-2 font-medium">
                <TrayIcon
                  aria-hidden
                  weight="duotone"
                  size={20}
                  className="text-primary"
                />
                {t("Wnioski w toku", "Pending requests")}
              </div>
              <SlidingNumber
                value={pending.length}
                className="text-xl font-semibold"
              />
              <Button
                size="sm"
                disabled={!s.actor.person || !s.eligible.length}
                onClick={() => go("leave", "new")}
              >
                <PlusIcon aria-hidden />
                {t("Złóż wniosek", "Request leave")}
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
      <div className="grid items-start gap-4 @3xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardIcon>
              <TrayIcon aria-hidden weight="duotone" />
            </CardIcon>
            <CardTitle render={<h2 />} className="flex items-center gap-2">
              {manage
                ? t("Sprawy do załatwienia", "Action required")
                : t("Status spraw", "Updates")}
              <Badge variant="secondary" aria-live="polite">
                <SlidingNumber value={count} />
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardPanel>
            {!count && (
              <Empty>
                <CheckCircleIcon
                  size={28}
                  weight="duotone"
                  aria-hidden
                  className="text-success"
                />
                <EmptyTitle>
                  {t("Wszystkie sprawy załatwione.", "You're all caught up.")}
                </EmptyTitle>
              </Empty>
            )}
            {gaps.map(x => {
              const a = m.live.find(
                y =>
                  y.code === x.code &&
                  y.date === x.date &&
                  blockedIds.has(y.id),
              );
              return (
                <div
                  key={x.date + x.code}
                  className="bg-warn-soft flex flex-wrap items-center gap-3 p-4"
                >
                  <WarningCircleIcon
                    size={28}
                    weight="duotone"
                    aria-hidden
                    className="text-warn shrink-0"
                  />
                  <div className="min-w-0 flex-1 basis-36">
                    <strong>
                      {t("Brakuje obsady", "Understaffed")} · {x.code}
                    </strong>
                    <div>
                      {x.start} – {x.end} · {x.total}/{x.minimum}{" "}
                      {x.qualified < x.qualifiedTarget && x.skill}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => go(a ? "swaps" : "roster", a?.id ?? x.date)}
                  >
                    <UsersThreeIcon aria-hidden weight="duotone" />
                    {a
                      ? t("Znajdź zastępstwo", "Find cover")
                      : t("Uzupełnij grafik", "Edit roster")}
                  </Button>
                </div>
              );
            })}
            {pending.map(l => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 p-4">
                <PersonAvatar name={byId.get(l.person) ?? ""} />
                <div className="min-w-0 flex-1 basis-40">
                  <strong className="font-semibold">
                    {manage ? byId.get(l.person) : l.policy.name}
                  </strong>
                  <p className="text-muted-foreground">
                    {manage && l.policy.name + " · "}
                    {displayDate(l.start, locale)}
                    {l.start !== l.end && " – " + displayDate(l.end, locale)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => go("leave", l.id)}
                >
                  <ArrowRightIcon aria-hidden />
                  {t("Sprawdź wniosek", "Review request")}
                </Button>
              </div>
            ))}
            {offers.map(o => (
              <div key={o.id} className="flex flex-wrap items-center gap-3 p-4">
                <ArrowsLeftRightIcon aria-hidden weight="duotone" size={24} />
                <div className="flex-1 basis-36">
                  <strong>
                    {byId.get(o.owner)} → {byId.get(o.target)}
                  </strong>
                  <p className="text-muted-foreground">
                    {o.status === "ready"
                      ? t("Zgoda na zamianę", "Exchange accepted")
                      : t("Oczekiwanie na odpowiedź", "Awaiting response")}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => go("swaps", o.id)}
                >
                  <ArrowRightIcon aria-hidden />
                  {t("Sprawdź zamianę", "Review exchange")}
                </Button>
              </div>
            ))}
          </CardPanel>
          <CardFooter>
            <Button variant="ghost" size="sm" onClick={() => go("leave")}>
              <TrayIcon aria-hidden weight="duotone" />
              {t("Wszystkie wnioski", "All requests")}
            </Button>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardIcon>
              <UsersThreeIcon weight="duotone" aria-hidden />
            </CardIcon>
            <CardTitle render={<h2 />}>
              {manage
                ? t("Dyżury dnia", "Day roster")
                : t("Moje dyżury", "My shifts")}
            </CardTitle>
            <CardAction>
              <Button variant="outline" size="sm" onClick={() => go("roster")}>
                <CalendarDotsIcon weight="duotone" aria-hidden />
                {t("Otwórz grafik", "Open roster")}
              </Button>
            </CardAction>
          </CardHeader>
          <CardPanel>
            {!(manage ? onDuty : duties).length && (
              <p className="text-muted-foreground p-4">
                {t("Brak dyżurów", "No shifts")}
              </p>
            )}
            {(manage ? onDuty : duties).map(a => (
              <div
                key={a.id}
                className="flex flex-wrap items-center gap-2 px-4 py-3"
              >
                {manage ? (
                  <PersonName name={byId.get(a.person) ?? "—"} />
                ) : (
                  <strong>{displayDate(a.date, locale)}</strong>
                )}
                <span className="text-muted-foreground ms-auto flex items-center gap-2 tabular-nums">
                  <Badge variant={night(a) ? "info" : "secondary"}>
                    {a.code}
                  </Badge>
                  {a.start} – {a.end}
                </span>
                {a.ack && (
                  <CheckCircleIcon
                    aria-label={t("Potwierdzono", "Acknowledged")}
                    className="text-success"
                    size={18}
                    weight="duotone"
                  />
                )}
              </div>
            ))}
          </CardPanel>
          {manage && waiting.size > 0 && (
            <CardFooter>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () =>
                  run({ type: "period", operation: "remind", reason: "" })
                }
              >
                <BellIcon aria-hidden weight="duotone" />
                {t("Przypomnij o grafiku", "Remind staff")} · {waiting.size}
              </Button>
            </CardFooter>
          )}
        </Card>
      </div>
    </>
  );
};
