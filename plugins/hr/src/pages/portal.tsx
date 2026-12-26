import {
  CaretLeftIcon,
  CaretRightIcon,
  CalendarCheckIcon,
  ClockIcon,
  SunIcon,
  MoonIcon,
  WarningCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useRef, useState, lazy, Suspense } from "react";
import { toast } from "sonner";
import { useLocale } from "use-intl";

import type { View, Command } from "../model";

import { add, monthOffset, monthOf, local, night } from "../calendar";
import { manifest } from "../manifest.gen";
import { coverage, required } from "../schedule";
import { Extras, Reports } from "./extras";
import { Requests, Swaps } from "./requests";
import { Roster } from "./roster";
import {
  FormError,
  useClock,
  useText,
  displayDate,
  type Panel,
} from "./shared";
const Settings = lazy(async () => import("./settings"));

type Mode = "team" | "me" | "admin";
const read = async (r: Response): Promise<View> => {
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      r.status === 403 || r.status === 401
        ? "denied"
        : (body?.error ?? "failed"),
    );
  }
  return (await r.json()) as View;
};
export const Portal = ({ mode }: { mode: Mode }) => {
  const t = useText(),
    locale = useLocale(),
    admin = mode === "admin",
    manage = mode !== "me";
  const [month, setMonth] = useState(() => monthOf(local("Europe/Warsaw"))),
    [ward, setWard] = useState<string>(),
    [tab, setTab] = useState("home"),
    [focus, setFocus] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const go = (next: string, id = "") => {
    setError("");
    setFocus(id);
    setTab(next);
  };
  const module = admin ? "admin" : "workforce";
  const body = { month, ward, team: manage };
  const query = useQuery({
    queryKey: ["hr", mode, month, ward],
    queryFn: async () =>
      read(
        await fetcher({
          plugin: manifest.id,
          module,
          path: "/view",
          method: "post",
          args: { body },
        }),
      ),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    enabled: !!month,
  });
  const s = query.data;
  const message = (code: string) =>
    (
      {
        denied: t(
          "Brak dostępu. Sprawdź konto i przypisanie do oddziału.",
          "Access denied. Check your account and team assignment.",
        ),
        gap: t(
          "Uzupełnij braki w obsadzie przed publikacją.",
          "Resolve staffing gaps before publishing.",
        ),
        stale: t(
          "Grafik został zmieniony. Sprawdź aktualne dane i ponów akcję.",
          "The roster changed. Review the refreshed data and retry.",
        ),
        rest: t(
          "Sprawdź odpoczynek, limity, kwalifikacje i kolizje zmian.",
          "Check rest, hours, qualifications and shift conflicts.",
        ),
        balance: t(
          "Brak dostępnego salda. Sprawdź przydział w kadrach.",
          "Insufficient balance. Check your allowance with HR.",
        ),
        deadline: t(
          "Termin minął. Wybierz inny okres.",
          "Deadline passed. Choose another period.",
        ),
        overlap: t(
          "Termin koliduje z innym wpisem.",
          "These dates overlap another entry.",
        ),
        duplicate: t(
          "Powtórzony numer, konto lub zaproszenie.",
          "Duplicate number, account or invitation.",
        ),
        hours: t(
          "Sprawdź liczbę godzin i opublikowany grafik.",
          "Check hours and published shifts.",
        ),
        unit: t(
          "Zachowaj jednostkę z pierwszego wniosku w roku.",
          "Use the same unit as your first request this year.",
        ),
        closed: t(
          "Okres lub dyżur jest już rozliczony.",
          "This period or shift has been settled.",
        ),
        dates: t(
          "Sprawdź daty i wybrany miesiąc.",
          "Check dates and selected month.",
        ),
        account: t("Sprawdź identyfikator konta.", "Check the account ID."),
        reason: t("Podaj powód decyzji.", "Enter a reason."),
        missing: t(
          "Brak zmiany w grafiku źródłowym.",
          "No matching shift in the source roster.",
        ),
        full: t("Limit zapisów został osiągnięty.", "All places are taken."),
      } as Record<string, string>
    )[code] ??
    t(
      "Nie udało się wykonać operacji. Sprawdź dane i spróbuj ponownie.",
      "Check the fields and try again.",
    );
  const run = async (action: Command) => {
    if (!s || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await read(
        await fetcher({
          plugin: manifest.id,
          module,
          path: "/change",
          method: "post",
          args: {
            body: {
              ...body,
              ward: ward ?? s.wards[0]?.id,
              revision: s.revision,
              action,
            },
          },
        }),
      );
      if (!("preview" in action && action.preview)) {
        await query.refetch();
        if (action.type !== "export")
          toast.success(t("Zmiany zapisane", "Changes saved"), {
            description: month,
          });
      }
      return result;
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(message(code));
      toast.error(message(code));
      if (code === "stale") await query.refetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (!s || query.error?.message === "denied")
    return (
      <div className="hr-app">
        {query.isPending ? (
          <div className="hr-skeleton" aria-busy="true" />
        ) : (
          <div role="alert">
            {message(query.error?.message ?? "")}
            {query.error?.message !== "denied" && (
              <button onClick={async () => query.refetch()}>
                {t("Spróbuj ponownie", "Retry")}
              </button>
            )}
          </div>
        )}
      </div>
    );
  const w = s.wards.find(x => x.id === ward) ?? s.wards[0],
    m = s.months[month];
  const data = { s, m, month, w, manage, run, go };
  const tabs = [
    [
      "home",
      manage ? t("Mój oddział", "Overview") : t("Moja praca", "My work"),
    ],
    ["roster", t("Grafik", "Roster")],
    ["leave", t("Wnioski", "Requests")],
    ["swaps", t("Zastępstwa", "Cover & swaps")],
    ...(manage ? [["reports", t("Rozliczenie", "Timesheets")]] : []),
    ...(s.settings.spots ||
    s.settings.options.length ||
    s.settings.locations.length
      ? [["extras", t("Usługi", "Services")]]
      : []),
    ...(admin
      ? [
          ["people", t("Pracownicy", "Employees")],
          ["settings", t("Ustawienia", "Settings")],
        ]
      : []),
  ];
  const path = locale === "pl" ? "/pl/hr" : "/hr";
  return (
    <div className="hr-app" data-busy={busy}>
      <header className="hr-top">
        <div>
          <div className="hr-kicker">
            <CalendarCheckIcon weight="duotone" />{" "}
            {admin
              ? "HR · AdminCP"
              : manage
                ? t("Panel oddziałowej", "Team workspace")
                : t("Panel pracownika", "Employee portal")}
          </div>
          <h1>
            {w?.name ?? t("Zacznij od oddziału", "Create your first team")}
          </h1>
        </div>
        <div className="hr-row">
          {s.wards.length > 1 && (
            <select
              aria-label={t("Oddział", "Team")}
              value={w.id}
              onChange={e => setWard(e.target.value)}
            >
              {s.wards.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
          {!admin && s.actor.teams.length > 0 && (
            <a href={manage ? path : path + "/team"}>
              {manage
                ? t("Mój profil", "My schedule")
                : t("Mój zespół", "My team")}
            </a>
          )}
          <div className="hr-picker">
            <button
              disabled={busy}
              aria-label={t("Poprzedni miesiąc", "Previous month")}
              onClick={() => setMonth(monthOffset(month, -1))}
            >
              <CaretLeftIcon />
            </button>
            <label>
              {new Date(month + "-01T12:00Z").toLocaleDateString(locale, {
                month: "long",
                year: "numeric",
                timeZone: "UTC",
              })}
              <input
                type="month"
                value={month}
                onChange={e => e.target.value && setMonth(e.target.value)}
              />
            </label>
            <button
              disabled={busy}
              aria-label={t("Następny miesiąc", "Next month")}
              onClick={() => setMonth(monthOffset(month, 1))}
            >
              <CaretRightIcon />
            </button>
          </div>
        </div>
      </header>
      {w && (
        <nav>
          {tabs.map(([k, label]) => (
            <button
              key={k}
              aria-current={tab === k ? "page" : undefined}
              onClick={() => go(k)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
      {error && (
        <p role="alert" className="hr-warn">
          {error}
        </p>
      )}
      <fieldset disabled={busy} key={month + w?.id + tab}>
        <FormError.Provider value={error}>
          <Suspense fallback={<div className="hr-skeleton" />}>
            {!w || tab === "settings" || tab === "people" ? (
              <Settings {...data} people={tab === "people"} />
            ) : tab === "home" ? (
              <Home {...data} />
            ) : tab === "roster" ? (
              <Roster {...data} />
            ) : tab === "leave" ? (
              <Requests {...data} focus={focus} />
            ) : tab === "swaps" ? (
              <Swaps {...data} focus={focus} />
            ) : tab === "reports" ? (
              <Reports {...data} />
            ) : (
              <Extras {...data} />
            )}
          </Suspense>
        </FormError.Provider>
      </fieldset>
    </div>
  );
};
const Home = ({ s, w, m, month, go, manage, run }: Panel) => {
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
  const short = (d: string) =>
    new Date(d + "T12:00Z").toLocaleDateString(locale, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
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
  const prior = new Set(previous);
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
  const tasks = [
    ...cards
      .filter(x => x.gap && manage)
      .map(x => {
        const blocked = m.live.find(
          a => a.date === x.date && a.code === x.code && blockedIds.has(a.id),
        );
        return {
          id: blocked?.id ?? "",
          when: x.start,
          what:
            t("Brakuje obsady", "Understaffed") +
            " · " +
            x.code +
            " · " +
            String(x.total) +
            "/" +
            String(x.minimum) +
            (x.qualified < x.qualifiedTarget ? " · " + x.skill : ""),
          target: blocked ? "swaps" : "roster",
          label: blocked
            ? t("Znajdź zastępstwo", "Find cover")
            : t("Uzupełnij grafik", "Edit roster"),
        };
      }),
    ...pending.map(x => ({
      id: x.id,
      when: short(x.start),
      what:
        (s.people.find(p => p.id === x.person)?.name ?? "—") +
        " · " +
        x.policy.name +
        (x.start !== x.end
          ? " · " + short(x.start) + " – " + short(x.end)
          : ""),
      target: "leave",
      label: t("Sprawdź wniosek", "Review request"),
    })),
    ...m.offers
      .filter(
        o =>
          ["ready", "asked"].includes(o.status) &&
          Date.parse(o.deadline) > timestamp,
      )
      .map(o => ({
        id: o.id,
        when: short(o.deadline.slice(0, 10)),
        what:
          o.status === "ready"
            ? t("Zgoda na zamianę", "Exchange accepted")
            : t("Oczekiwanie na odpowiedź", "Awaiting response"),
        target: "swaps",
        label: t("Sprawdź zamianę", "Review exchange"),
      })),
  ];
  const waiting = list.filter(x => !x.ack && x.date >= date);
  return (
    <>
      <header>
        <h2>
          {manage
            ? t("Obsada", "Coverage")
            : t("Najbliższe dyżury", "Upcoming shifts")}
        </h2>
        <span>{displayDate(date, locale)}</span>
      </header>
      {!m.versions[w.id] && (
        <p>{t("Brak opublikowanego grafiku", "No published roster")}</p>
      )}
      <div className="hr-cards">
        {manage
          ? cards.map(x => (
              <section
                key={x.code + x.date}
                className={x.gap ? "hr-attention" : ""}
              >
                <header>
                  <span className="hr-symbol">
                    {night(x) ? (
                      <MoonIcon weight="duotone" />
                    ) : (
                      <SunIcon weight="duotone" />
                    )}
                    {x.now
                      ? t("Teraz", "Now")
                      : night(x)
                        ? t("Noc", "Night")
                        : t("Dzień", "Day")}{" "}
                    · {x.start} – {x.end}
                  </span>
                  {x.gap ? (
                    <WarningCircleIcon weight="duotone" />
                  ) : (
                    <CheckCircleIcon weight="duotone" />
                  )}
                </header>
                <b>
                  {x.total} <small>/ {x.minimum}</small>
                </b>
                <small>
                  {x.gap
                    ? x.qualified < x.qualifiedTarget
                      ? t("Brak kwalifikacji", "Missing skill") +
                        " · " +
                        x.skill
                      : t("Brakuje osób", "People needed") +
                        " · " +
                        String(x.minimum - x.total)
                    : t("Pełna obsada", "Fully staffed")}
                </small>
              </section>
            ))
          : duties.slice(0, 2).map(x => (
              <section key={x.id}>
                <span className="hr-symbol">
                  <ClockIcon weight="duotone" />
                  {displayDate(x.date, locale)}
                </span>
                <b>
                  {x.start} – {x.end}
                </b>
                {!x.ack ? (
                  <button onClick={async () => run({ type: "ack", id: x.id })}>
                    {t("Potwierdź odczyt", "Acknowledge")}
                  </button>
                ) : (
                  t("Potwierdzono", "Acknowledged")
                )}
              </section>
            ))}
        <section>
          <header>
            <span>{t("Wnioski w toku", "Pending requests")}</span>
            <ClockIcon weight="duotone" />
          </header>
          <b>{pending.length}</b>
          <button className="hr-link" onClick={() => go("leave")}>
            {manage
              ? t("Przejrzyj wnioski", "Review requests")
              : t("Złóż wniosek", "Request leave")}{" "}
            <ArrowRightIcon />
          </button>
        </section>
      </div>
      <section>
        <header>
          <h2>{t("Sprawy do załatwienia", "Action required")}</h2>
          <button onClick={() => go("roster")}>
            {t("Otwórz grafik", "Open roster")} <ArrowRightIcon />
          </button>
        </header>
        {!tasks.length && (
          <p>{t("Wszystkie sprawy załatwione.", "You're all caught up.")}</p>
        )}
        {tasks.map(({ when, what, target, id, label }) => (
          <div className="hr-line" key={target + id + what + when}>
            <span className="hr-time">{when}</span>
            <strong>{what}</strong>
            <button className="hr-link" onClick={() => go(target, id)}>
              {label} <ArrowRightIcon />
            </button>
          </div>
        ))}
      </section>
      {manage && (
        <section>
          <header>
            <h2>{t("Na zmianie", "On duty")}</h2>
            {!!waiting.length && (
              <button
                onClick={async () =>
                  run({ type: "period", operation: "remind", reason: "" })
                }
              >
                {t("Przypomnij o grafiku", "Remind staff")} ·{" "}
                {new Set(waiting.map(x => x.person)).size}
              </button>
            )}
          </header>
          {list
            .filter(a => a.date === date || (prior.has(a) && date === s.today))
            .map(a => (
              <div key={a.id} className="hr-line">
                <span className="hr-time">{a.start}</span>
                <strong>{s.people.find(p => p.id === a.person)?.name}</strong>
                <span>
                  {a.code} · {a.start} – {a.end}
                </span>
                <small>
                  {a.ack
                    ? t("Potwierdzono", "Acknowledged")
                    : t("Do potwierdzenia", "Awaiting confirmation")}
                </small>
              </div>
            ))}
        </section>
      )}
    </>
  );
};
