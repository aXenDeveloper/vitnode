import {
  EyeIcon,
  PlusIcon,
  CopyIcon,
  ClockCounterClockwiseIcon,
  ArrowUUpLeftIcon,
  XIcon,
  CheckIcon,
  PrinterIcon,
  MagicWandIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@vitnode/core/components/ui/table";
import { useState, useCallback } from "react";
import { useLocale } from "use-intl";

import type { Command, Shift, View } from "../model";

import { range, weekDay, night, monthOffset } from "../calendar";
import { summary, gaps, coverage } from "../schedule";
import {
  type Panel,
  Section,
  Field,
  displayDate,
  Form,
  PersonName,
  duration,
  useText,
} from "./shared";

export const Roster = ({ s, w, m, month, manage, run, focus }: Panel) => {
  const t = useText(),
    locale = useLocale(),
    days = range(month),
    zone = s.settings.zone;
  const [selectedDay, setSelectedDay] = useState(
    focus && days.includes(focus)
      ? focus
      : days.includes(s.today)
        ? s.today
        : days[0],
  );
  const revealDay = useCallback((button: HTMLElement | null) => {
    const container = button?.closest<HTMLElement>(
      '[data-slot="table-container"]',
    );
    if (!container || !button) return;
    const rect = button.getBoundingClientRect();
    const bounds = container.getBoundingClientRect();
    const pinned =
      container.querySelector("th")?.getBoundingClientRect().width ?? 0;
    if (rect.left < bounds.left + pinned || rect.right > bounds.right) {
      container.scrollLeft +=
        rect.left + rect.width / 2 - bounds.left - (bounds.width + pinned) / 2;
    }
  }, []);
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
  const byId = new Map(s.people.map(p => [p.id, p.name]));
  const assignments = shown
    .filter(a => a.date === selectedDay)
    .sort((a, b) => a.start.localeCompare(b.start));
  const vacant = gaps(w, month, s.people, shown, zone);
  const [undo, setUndo] = useState<Shift[]>();
  const choose = (p: string, d: string) => {
    if (!manage || !draft) return;
    const item = cells.get(p + d);
    setSelectedDay(d);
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
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPreview(undefined);
                setShowLive(draft);
              }}
            >
              <EyeIcon aria-hidden weight="duotone" />
              {draft
                ? t("Pokaż opublikowany", "Show published")
                : t("Edytuj szkic", "Edit draft")}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                setDate(selectedDay);
                setModal("wish");
              }}
            >
              <PlusIcon aria-hidden />
              {t("Dodaj preferencję", "Add preference")}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={print}>
            <PrinterIcon weight="duotone" aria-hidden />
            {t("Drukuj", "Print")}
          </Button>
        </div>
      </header>
      {manage && draft && (
        <div className="hr-row">
          {!preview ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => choose(person, selectedDay)}
                disabled={!person}
              >
                <PlusIcon aria-hidden />
                {t("Dodaj zmiany", "Assign shifts")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModal("copy")}
              >
                <CopyIcon aria-hidden weight="duotone" />
                {t("Kopiuj poprzedni miesiąc", "Copy last month")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModal("restore")}
              >
                <ClockCounterClockwiseIcon aria-hidden weight="duotone" />
                {t("Przywróć wersję", "Restore published")}
              </Button>
              {undo && (
                <Button size="sm" variant="outline" onClick={restore}>
                  <ArrowUUpLeftIcon aria-hidden weight="duotone" />
                  {t("Cofnij", "Undo")}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModal("generate")}
              >
                <MagicWandIcon weight="duotone" aria-hidden />
                {t("Zaproponuj grafik", "Suggest shifts")}
              </Button>
              <Button
                size="sm"
                variant="default"

                onClick={() => setModal("publish")}
              >
                <PaperPlaneTiltIcon weight="duotone" aria-hidden />
                {t("Opublikuj grafik", "Publish roster")}
              </Button>
            </>
          ) : (
            <>
              <strong>{t("Podgląd propozycji", "Proposed roster")}</strong>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setPreview(undefined)}
              >
                <XIcon aria-hidden />
                {t("Odrzuć propozycję", "Discard suggestion")}
              </Button>
              <Button
                size="sm"
                variant="default"

                onClick={async () => {
                  if (await run({ type: "generate", preview: false, strategy }))
                    setPreview(undefined);
                }}
              >
                <CheckIcon aria-hidden />
                {t("Zastosuj w szkicu", "Apply to draft")}
              </Button>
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
        <Section>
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
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => run({ type: "ack", id: a.id })}
                >
                  <CheckIcon aria-hidden />
                  {t("Potwierdź odczyt", "Acknowledge")}
                </Button>
              )}
            </div>
          ))}
        </Section>
      )}
      <Section className="print:hidden">
        <header>
          <h2>
            {manage
              ? t("Obsada dnia", "Day coverage")
              : t("Mój dzień", "My day")}
          </h2>
          <NativeSelect
            aria-label={t("Wybrany dzień", "Selected day")}
            value={selectedDay}
            onChange={e => setSelectedDay(e.target.value)}
          >
            {days.map(d => (
              <option key={d} value={d}>
                {displayDate(d, locale)}
              </option>
            ))}
          </NativeSelect>
        </header>
        {manage &&
          vacant
            .filter(g => g.date === selectedDay)
            .map(g => (
              <p className="hr-warn" key={g.code}>
                {t("Braki w obsadzie", "Coverage gap")} · {g.code}
              </p>
            ))}
        {assignments.length ? (
          <div className="grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
            {assignments.map(a => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
              >
                <PersonName name={byId.get(a.person) ?? "—"} />
                <Badge variant={night(a) ? "secondary" : "info"}>
                  {a.code} · {a.start}–{a.end}
                </Badge>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">
            {t("Brak dyżurów na ten dzień", "No shifts on this day")}
          </p>
        )}
      </Section>
      <div className="hr-scroll">
        <Table className="hr-grid">
          <TableHeader>
            <TableRow>
              <TableHead>{t("Zespół", "Team")}</TableHead>
              {days.map(d => (
                <TableHead key={d} data-weekend={[0, 6].includes(weekDay(d))}>
                  <Button
                    size="sm"
                    variant={d === selectedDay ? "default" : "ghost"}
                    aria-label={displayDate(d, locale)}
                    ref={d === selectedDay ? revealDay : undefined}
                    aria-pressed={d === selectedDay}
                    className="h-auto min-w-9 flex-col gap-0 px-1 py-1"
                    onClick={() => setSelectedDay(d)}
                  >
                    <small>
                      {new Date(d).toLocaleDateString(locale, {
                        weekday: "short",
                        timeZone: "UTC",
                      })}
                    </small>
                    {+d.slice(-2)}
                  </Button>
                </TableHead>
              ))}
              <TableHead>{t("Godziny", "Hours")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.people.map(p => (
              <TableRow key={p.id}>
                <TableHead>
                  <PersonName name={p.name} />
                </TableHead>
                {days.map(d => {
                  const a = cells.get(p.id + d),
                    off = a && blocked.has(a.id);
                  const wish = wishes.get(p.id + d);
                  return (
                    <TableCell
                      key={d}
                      data-selected-day={d === selectedDay}
                      data-weekend={[0, 6].includes(weekDay(d))}
                    >
                      <Button
                        variant="ghost"
                        size="sm"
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
                      </Button>
                    </TableCell>
                  );
                })}
                <TableCell>
                  {duration(summary(p, shown, zone).planned)}
                </TableCell>
              </TableRow>
            ))}
            {manage &&
              w.shifts.map(x => (
                <TableRow key={x.code}>
                  <TableHead>
                    {t("Obsada", "Coverage")} · {x.code}
                  </TableHead>
                  {days.map(d => {
                    const c = coverage(
                      { ...x, ward: w.id, date: d, id: "", person: "" },
                      s.people,
                      shown,
                      zone,
                    );
                    return (
                      <TableCell
                        key={d}
                        className={
                          vacant.some(g => g.date === d && g.code === x.code)
                            ? "hr-away"
                            : ""
                        }
                      >
                        {c.total}/
                        {x.weekdays.includes(weekDay(d)) ? x.minimum : 0}
                      </TableCell>
                    );
                  })}
                  <TableCell />
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>
      {!!m.preferences.length && (
        <Section>
          <h2>{t("Preferencje", "Preferences")}</h2>
          {m.preferences.map(x => (
            <p key={x.person + x.date}>
              {x.date} · {s.people.find(p => p.id === x.person)?.name} ·{" "}
              {x.value}
            </p>
          ))}
        </Section>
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
