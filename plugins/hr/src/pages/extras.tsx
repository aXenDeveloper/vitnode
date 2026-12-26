import {
  DownloadSimpleIcon,
  CheckIcon,
  FileCsvIcon,
  CarIcon,
  XIcon,
  FileXlsIcon,
  LockKeyIcon,
  ClockIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@vitnode/core/components/ui/table";
import { useState } from "react";

import { monthOf, range, weekDay, local, lastDay, lengthOf } from "../calendar";
import { summary } from "../schedule";
import { calendar, download, exportRows } from "./files";
import {
  Section,
  Field,
  Form,
  Toggle,
  PersonName,
  type Panel,
  useText,
  duration,
} from "./shared";
export const Extras = ({ s, w, m, month, run }: Panel) => {
  const t = useText(),
    me = s.actor.person,
    settings = s.settings;
  const [date, setDate] = useState(
      monthOf(s.today) === month ? s.today : month + "-01",
    ),
    [night, setNight] = useState(false);
  const blocked = new Set(s.blocked);
  const [option, setOption] = useState(
    () => m.benefits.find(x => x.person === me)?.value ?? "",
  );
  const sealed = m.sealed || s.cutoff <= local(settings.zone);
  return (
    <>
      <h2>{t("Usługi pracownicze", "Employee services")}</h2>
      {me && (
        <Section>
          <header>
            <h2>{t("Mój kalendarz", "My calendar")}</h2>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                if (await run({ type: "export", format: "ics" }))
                  download(
                    month + ".ics",
                    calendar(
                      m.live.filter(a => a.person === me && !blocked.has(a.id)),
                      settings.zone,
                    ),
                  );
              }}
            >
              <DownloadSimpleIcon aria-hidden weight="duotone" />
              {t("Pobierz dyżury", "Download shifts")} · ICS
            </Button>
          </header>
        </Section>
      )}
      {!!settings.options.length && (s.benefitAllowed || s.actor.admin) && (
        <Section>
          <header>
            <h2>{settings.benefit}</h2>
            <Badge variant={sealed ? "secondary" : "info"}>
              {sealed
                ? t("Zapisy zamknięte", "Enrolment closed")
                : t("Zapisy do", "Closes at")}{" "}
              · {s.cutoff.replace("T", " ")}
            </Badge>
          </header>
          {me && s.benefitAllowed && (
            <div className="hr-row">
              <Field
                label={t("Mój wariant", "My plan")}
                value={option}
                choices={[
                  ["", t("Rezygnuję", "Opt out")],
                  ...settings.options.map(x => [x, x]),
                ]}
                on={setOption}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={sealed}
                onClick={async () => run({ type: "benefit", value: option })}
              >
                <CheckIcon aria-hidden />
                {t("Zapisz wybór", "Save choice")}
              </Button>
            </div>
          )}
          {s.actor.admin && (
            <>
              <p>
                {t("Deklaracje", "Declarations")} ·{" "}
                {m.benefits.filter(x => x.value).length}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (await run({ type: "export", format: "csv" }))
                    await exportRows(
                      "benefits-" + month,
                      "csv",
                      m.benefits.flatMap(b => {
                        const p = s.people.find(p => p.id === b.person);
                        return p ? [[p.number, p.name, b.value]] : [];
                      }),
                    );
                }}
              >
                <FileCsvIcon aria-hidden weight="duotone" />
                {w.name} · CSV
              </Button>
            </>
          )}
        </Section>
      )}
      {!!settings.spots && (
        <Section>
          <header>
            <h2>Parking</h2>
            <span>
              {settings.spots} {t("miejsc", "spaces")}
            </span>
          </header>
          {me && (
            <div className="hr-row">
              <Field
                label={t("Dzień", "Day")}
                type="date"
                value={date}
                min={month + "-01"}
                max={lastDay(month)}
                on={setDate}
              />
              <Toggle
                label={t("Z nocą", "Overnight")}
                checked={night}
                on={setNight}
              />
              <Button
                size="sm"
                variant="default"

                onClick={async () =>
                  run({ type: "parking", date, night, release: false })
                }
              >
                <CarIcon aria-hidden weight="duotone" />
                {t("Zarezerwuj miejsce", "Reserve space")}
              </Button>
            </div>
          )}
          {m.parking.map(r => (
            <div className="hr-line" key={r.person + r.date}>
              <strong>
                {s.people.find(p => p.id === r.person)?.name} · {r.date} –{" "}
                {r.last}
              </strong>
              <span>
                {r.spot
                  ? "P" + String(r.spot)
                  : t("Lista oczekujących", "Waiting list")}
              </span>
              {r.person === me && (
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () =>
                    run({
                      type: "parking",
                      date: r.date,
                      night: false,
                      release: true,
                    })
                  }
                >
                  <XIcon aria-hidden />
                  {t("Zwolnij miejsce", "Release space")}
                </Button>
              )}
            </div>
          ))}
        </Section>
      )}
    </>
  );
};
export const Reports = ({ s, m, month, w, run }: Panel) => {
  const t = useText(),
    [editing, setEditing] = useState(""),
    [actual, setActual] = useState(0),
    [reason, setReason] = useState(""),
    [close, setClose] = useState(false);
  const blocked = new Set(s.blocked),
    holidays = new Set(w.holidays),
    days = range(month);
  const zone = s.settings.zone,
    list = m.live.filter(a => !blocked.has(a.id)),
    closed = m.closedWards.includes(w.id);
  const columns = [
    t("Pracownik", "Employee"),
    t("Wymiar", "Target"),
    t("Plan", "Plan"),
    t("Wykonanie", "Actual"),
    t("Różnica", "Delta"),
    t("Noce", "Nights"),
    t("Weekendy", "Weekends"),
    t("Święta", "Holidays"),
  ];
  const rows = s.people.map(p => {
    const a = summary(p, list, zone, w.holidays),
      target = Math.round(
        ((p.minutes * p.fte) / 100) *
          days.filter(
            d =>
              ![0, 6].includes(weekDay(d)) &&
              !holidays.has(d) &&
              d >= p.start &&
              (!p.end || p.end >= d),
          ).length,
      );
    return [
      p.name,
      ...[
        target,
        a.planned,
        a.actual,
        a.actual - target,
        a.nights,
        a.weekends,
        a.holidays,
      ].map(String),
    ];
  });
  const save = async (format: "csv" | "xlsx") => {
    if (await run({ type: "export", format }))
      await exportRows("hr-" + month, format, [columns, ...rows]);
  };
  return (
    <>
      <header>
        <h2>{t("Rozliczenie w minutach", "Timesheet in minutes")}</h2>
        <div className="hr-row">
          <Button size="sm" variant="outline" onClick={async () => save("csv")}>
            <FileCsvIcon aria-hidden weight="duotone" />
            CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => save("xlsx")}
          >
            <FileXlsIcon aria-hidden weight="duotone" />
            XLSX
          </Button>
          {(!closed || s.actor.admin) && (
            <Button size="sm" variant="outline" onClick={() => setClose(true)}>
              <LockKeyIcon aria-hidden weight="duotone" />
              {closed
                ? t("Otwórz ponownie", "Reopen period")
                : t("Zamknij okres", "Close period")}
            </Button>
          )}
        </div>
      </header>
      <div className="hr-scroll">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map(x => (
                <TableHead key={x}>{x}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={s.people[i].id}>
                {r.map((v, j) => (
                  <TableCell key={columns[j]}>{v}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Section>
        {list.map(a => (
          <div key={a.id} className="hr-line">
            <strong>
              {a.date} · {a.code}
            </strong>
            <PersonName
              name={s.people.find(p => p.id === a.person)?.name ?? ""}
            />
            <span>
              {duration(lengthOf(a, zone))} →{" "}
              {a.actual === undefined ? "—" : duration(a.actual)}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={closed}
              onClick={() => {
                setEditing(a.id);
                setActual(a.actual ?? lengthOf(a, zone));
              }}
            >
              <ClockIcon aria-hidden weight="duotone" />
              {t("Wpisz czas", "Record time")}
            </Button>
          </div>
        ))}
      </Section>
      {editing && (
        <Form
          title={t("Czas pracy", "Working time")}
          close={() => setEditing("")}
          save={async () => run({ type: "actual", id: editing, value: actual })}
        >
          <Field
            label={t("Minuty", "Minutes")}
            value={actual}
            min={0}
            max={1440}
            type="number"
            on={v => setActual(+v)}
          />
        </Form>
      )}
      {close && (
        <Form
          title={
            closed
              ? t("Otwórz okres", "Reopen period")
              : t("Zamknij okres", "Close period")
          }
          close={() => setClose(false)}
          save={async () =>
            run({
              type: "period",
              operation: closed ? "reopen" : "close",
              reason,
            })
          }
        >
          <Field
            label={t("Powód", "Reason")}
            value={reason}
            on={setReason}
            required={closed}
          />
        </Form>
      )}
    </>
  );
};
