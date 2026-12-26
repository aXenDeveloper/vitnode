import {
  PrinterIcon,
  MagicWandIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { useState } from "react";
import { useLocale } from "use-intl";

import type { Command, Shift, View } from "../model";

import { range, weekDay, night, monthOffset } from "../calendar";
import { summary, gaps, coverage } from "../schedule";
import {
  type Panel,
  Field,
  Form,
  PersonName,
  duration,
  useText,
} from "./shared";

export const Roster = ({ s, w, m, month, manage, run }: Panel) => {
  const t = useText(),
    locale = useLocale(),
    days = range(month),
    zone = s.settings.zone;
  const [showLive, setShowLive] = useState(false),
    [modal, setModal] = useState(""),
    [date, setDate] = useState(days[0]),
    [until, setUntil] = useState(days[days.length - 1]),
    [person, setPerson] = useState(s.people[0]?.id ?? ""),
    [code, setCode] = useState(""),
    [start, setStart] = useState(""),
    [end, setEnd] = useState(""),
    [pattern, setPattern] = useState("single"),
    [pref, setPref] =
      useState<Extract<Command, { type: "preference" }>["value"]>("off");
  const [preview, setPreview] = useState<View>(),
    [strategy, setStrategy] = useState<"minimal" | "balanced" | "wishes">(
      "minimal",
    );
  const draft = manage && !showLive;
  const items = (preview?.months[month] ?? m)[draft ? "draft" : "live"];
  const blocked = new Set((preview ?? s).blocked),
    holidays = new Set(w.holidays);
  const cells = new Map(items.map(a => [a.person + a.date, a]));
  const wishes = new Map(m.preferences.map(a => [a.person + a.date, a]));
  const shown = items.filter(x => !blocked.has(x.id));
  const vacant = gaps(w, month, s.people, shown, zone);
  const [undo, setUndo] = useState<Shift[]>();
  const choose = (p: string, d: string) => {
    if (!manage || !draft) return;
    const item = cells.get(p + d);
    setPerson(p);
    setDate(d);
    setUntil(days[days.length - 1]);
    setCode(item?.code ?? w.shifts[0].code);
    setStart("");
    setEnd("");
    setPattern("single");
    setModal("assign");
  };
  const change = async () => {
    const dates =
      pattern === "single" ? [date] : days.filter(d => d >= date && d <= until);
    const commands = dates.map((d, i) => ({
      date: d,
      person,
      code:
        pattern === "office" && ([0, 6].includes(weekDay(d)) || holidays.has(d))
          ? null
          : pattern === "cycle"
            ? ([w.shifts[0].code, w.shifts[1]?.code, null, null][i % 4] ?? null)
            : code || null,
      start: start || undefined,
      end: end || undefined,
    }));
    setUndo([...items]);
    return run({ type: "assign", items: commands });
  };
  const restore = async () => {
    if (!undo) return;
    const previous = undo.map(a => ({
      date: a.date,
      person: a.person,
      code: a.code,
      start: a.start,
      end: a.end,
    }));
    if (
      await run({
        type: "assign",
        items: [
          ...items
            .filter(
              a => !undo.some(u => u.person === a.person && u.date === a.date),
            )
            .map(a => ({ date: a.date, person: a.person, code: null })),
          ...previous,
        ],
      })
    )
      setUndo(undefined);
  };
  const period = async (operation: "publish" | "restore" | "copy") =>
    run({ type: "period", operation, reason: "" });
  const print = async () => {
    if (await run({ type: "export", format: "print" })) window.print();
  };
  const mine = m.live
    .filter(a => a.person === s.actor.person && !blocked.has(a.id))
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <header>
        <div>
          <h2>
            {draft
              ? t("Szkic grafiku", "Roster draft")
              : t("Opublikowany grafik", "Published roster")}{" "}
            · {m.versions[w.id]}
          </h2>
          <small>
            {w.shifts
              .map(k => k.code + " " + k.start + "–" + k.end)
              .join("   ·   ")}{" "}
            · × {t("nieobecność", "unavailable")}
          </small>
        </div>
        <div className="hr-row">
          {manage ? (
            <button
              onClick={() => {
                setPreview(undefined);
                setShowLive(draft);
              }}
            >
              {draft
                ? t("Pokaż opublikowany", "Show published")
                : t("Edytuj szkic", "Edit draft")}
            </button>
          ) : (
            <button className="hr-primary" onClick={() => setModal("wish")}>
              {t("Dodaj preferencję", "Add preference")}
            </button>
          )}
          <button onClick={print}>
            <PrinterIcon weight="duotone" />
            {t("Drukuj", "Print")}
          </button>
        </div>
      </header>
      {manage && draft && (
        <div className="hr-row">
          {!preview ? (
            <>
              <button onClick={() => choose(person, date)} disabled={!person}>
                {t("Dodaj zmiany", "Assign shifts")}
              </button>
              <button onClick={() => setModal("copy")}>
                {t("Kopiuj poprzedni miesiąc", "Copy last month")}
              </button>
              <button onClick={() => setModal("restore")}>
                {t("Przywróć wersję", "Restore published")}
              </button>
              {undo && <button onClick={restore}>{t("Cofnij", "Undo")}</button>}
              <button onClick={() => setModal("generate")}>
                <MagicWandIcon weight="duotone" />
                {t("Zaproponuj grafik", "Suggest shifts")}
              </button>
              <button
                className="hr-primary"
                onClick={() => setModal("publish")}
              >
                <PaperPlaneTiltIcon weight="duotone" />
                {t("Opublikuj grafik", "Publish roster")}
              </button>
            </>
          ) : (
            <>
              <strong>{t("Podgląd propozycji", "Proposed roster")}</strong>
              <button onClick={() => setPreview(undefined)}>
                {t("Odrzuć propozycję", "Discard suggestion")}
              </button>
              <button
                className="hr-primary"
                onClick={async () => {
                  if (await run({ type: "generate", preview: false, strategy }))
                    setPreview(undefined);
                }}
              >
                {t("Zastosuj w szkicu", "Apply to draft")}
              </button>
            </>
          )}
        </div>
      )}
      {manage && !!vacant.length && (
        <details className="hr-warn">
          <summary>
            {t("Braki w obsadzie", "Staffing gaps")} · {vacant.length}
          </summary>
          {vacant.map(a => (
            <p key={a.date + a.code}>
              {a.date} · {a.code} · {a.total}/{a.minimum} {a.skill}
            </p>
          ))}
        </details>
      )}
      {!manage && (
        <section>
          <h2>{t("Moje zmiany", "My shifts")}</h2>
          {mine.map(a => (
            <div key={a.id} className="hr-line">
              <strong>{a.date}</strong>
              <span>
                {a.start} – {a.end}
              </span>
              {a.remote && (
                <Field
                  label={t("Miejsce pracy", "Location")}
                  value={a.place ?? "site"}
                  choices={[
                    ["site", w.name],
                    ...s.settings.locations.map(l => [l, l]),
                  ]}
                  on={async value => run({ type: "location", id: a.id, value })}
                />
              )}
              {!a.ack && (
                <button onClick={async () => run({ type: "ack", id: a.id })}>
                  {t("Potwierdź odczyt", "Acknowledge")}
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      <div className="hr-scroll">
        <table className="hr-grid">
          <thead>
            <tr>
              <th>{t("Zespół", "Team")}</th>
              {days.map(d => (
                <th key={d} data-weekend={[0, 6].includes(weekDay(d))}>
                  <small>
                    {new Date(d).toLocaleDateString(locale, {
                      weekday: "short",
                      timeZone: "UTC",
                    })}
                  </small>
                  <br />
                  {+d.slice(-2)}
                </th>
              ))}
              <th>{t("Godziny", "Hours")}</th>
            </tr>
          </thead>
          <tbody>
            {s.people.map(p => (
              <tr key={p.id}>
                <th>
                  <PersonName name={p.name} />
                </th>
                {days.map(d => {
                  const a = cells.get(p.id + d),
                    off = a && blocked.has(a.id);
                  const wish = wishes.get(p.id + d);
                  return (
                    <td key={d} data-weekend={[0, 6].includes(weekDay(d))}>
                      <button
                        disabled={!draft || !!preview}
                        aria-label={p.name + " " + d + " " + (a?.code ?? "")}
                        title={a ? a.start + " – " + a.end : wish?.value}
                        className={
                          off
                            ? "hr-away"
                            : a
                              ? night(a)
                                ? "hr-night"
                                : "hr-day"
                              : ""
                        }
                        onClick={() => choose(p.id, d)}
                      >
                        {off ? "×" : (a?.code ?? (wish ? "☆" : "·"))}
                      </button>
                    </td>
                  );
                })}
                <td>{duration(summary(p, shown, zone).planned)}</td>
              </tr>
            ))}
            {manage &&
              w.shifts.map(x => (
                <tr key={x.code}>
                  <th>
                    {t("Obsada", "Coverage")} · {x.code}
                  </th>
                  {days.map(d => {
                    const c = coverage(
                      { ...x, ward: w.id, date: d, id: "", person: "" },
                      s.people,
                      shown,
                      zone,
                    );
                    return (
                      <td
                        key={d}
                        className={
                          vacant.some(g => g.date === d && g.code === x.code)
                            ? "hr-away"
                            : ""
                        }
                      >
                        {c.total}/
                        {x.weekdays.includes(weekDay(d)) ? x.minimum : 0}
                      </td>
                    );
                  })}
                  <td />
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {!!m.preferences.length && (
        <section>
          <h2>{t("Preferencje", "Preferences")}</h2>
          {m.preferences.map(x => (
            <p key={x.person + x.date}>
              {x.date} · {s.people.find(p => p.id === x.person)?.name} ·{" "}
              {x.value}
            </p>
          ))}
        </section>
      )}
      {modal === "assign" && (
        <Form
          title={t("Zaplanuj zmianę", "Assign shift")}
          close={() => setModal("")}
          save={change}
        >
          <Field
            label={t("Pracownik", "Employee")}
            value={person}
            on={setPerson}
            choices={s.people.map(p => [p.id, p.name])}
          />
          <Field
            label={t("Wzorzec", "Pattern")}
            value={pattern}
            on={setPattern}
            choices={[
              ["single", t("Pojedyncza zmiana", "Single shift")],
              ["range", t("Wybrany zakres", "Range")],
              ["office", t("Poniedziałek – piątek", "Monday – Friday")],
              ["cycle", t("Dzień, noc, wolne, wolne", "Day, night, off, off")],
            ]}
          />
          <Field
            type="date"
            label={t("Od", "From")}
            value={date}
            min={days[0]}
            max={days.at(-1)}
            on={setDate}
          />
          {pattern !== "single" && (
            <Field
              type="date"
              label={t("Do", "Through")}
              value={until}
              min={date}
              max={days.at(-1)}
              on={setUntil}
            />
          )}
          {pattern !== "cycle" && (
            <>
              <Field
                label={t("Zmiana", "Shift")}
                value={code}
                on={setCode}
                choices={[
                  ["", t("Wolne", "Off")],
                  ...w.shifts.map(x => [
                    x.code,
                    x.code + " · " + x.start + "–" + x.end,
                  ]),
                ]}
              />
              <div className="hr-pair">
                <Field
                  type="time"
                  label={t("Inny początek", "Override start")}
                  value={start}
                  on={setStart}
                />
                <Field
                  type="time"
                  label={t("Inny koniec", "Override end")}
                  value={end}
                  on={setEnd}
                />
              </div>
            </>
          )}
        </Form>
      )}
      {modal === "wish" && (
        <Form
          title={t("Preferencje do grafiku", "Shift preferences")}
          close={() => setModal("")}
          save={async () => run({ type: "preference", date, value: pref })}
        >
          <p>
            {t("Termin", "Deadline")} · {monthOffset(month, -1)}-{w.requestDay}
          </p>
          <Field
            label={t("Data", "Date")}
            value={date}
            type="date"
            min={days[0]}
            max={days.at(-1)}
            on={setDate}
          />
          <Field
            label={t("Preferencja", "Preference")}
            value={pref}
            on={v => setPref(v as typeof pref)}
            choices={[
              ["off", t("Proszę o wolne", "Prefer time off")],
              ["day", t("Dzień", "Day")],
              ["night", t("Noc", "Night")],
              ["extra", t("Wezmę dodatkowy dyżur", "Available for cover")],
              ["clear", t("Usuń preferencję", "Clear preference")],
            ]}
          />
        </Form>
      )}
      {modal === "generate" && (
        <Form
          title={t("Zaproponuj grafik", "Suggest shifts")}
          close={() => setModal("")}
          button={t("Pokaż propozycję", "Preview suggestion")}
          save={async () => {
            const v = await run({ type: "generate", strategy, preview: true });
            setPreview(v);
            return v;
          }}
        >
          <Field
            label={t("Priorytet", "Priority")}
            value={strategy}
            on={v => setStrategy(v as typeof strategy)}
            choices={[
              ["minimal", t("Uzupełnij tylko braki", "Fill gaps only")],
              ["balanced", t("Wyrównaj obciążenie", "Balance workload")],
              [
                "wishes",
                t("Uwzględnij więcej próśb", "Prioritise preferences"),
              ],
            ]}
          />
          <p>
            {t(
              "Ręcznie wpisane zmiany zostaną zachowane.",
              "Manual assignments are locked.",
            )}
          </p>
        </Form>
      )}
      {(modal === "copy" || modal === "publish" || modal === "restore") && (
        <Form
          title={
            modal === "publish"
              ? t("Opublikować grafik?", "Publish roster?")
              : t("Zastąpić bieżący szkic?", "Replace current draft?")
          }
          close={() => setModal("")}
          save={async () => period(modal)}
        >
          <p>
            {w.name} · {month} · {items.length} {t("zmian", "shifts")}
          </p>
        </Form>
      )}
    </>
  );
};
