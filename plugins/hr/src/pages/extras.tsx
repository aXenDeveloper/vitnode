import { useState } from "react";

import { monthOf, range, weekDay, local, lastDay, lengthOf } from "../calendar";
import { summary } from "../schedule";
import { calendar, download, exportRows } from "./files";
import {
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
        <section>
          <header>
            <h2>{t("Mój kalendarz", "My calendar")}</h2>
            <button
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
              {t("Pobierz dyżury", "Download shifts")} · ICS
            </button>
          </header>
        </section>
      )}
      {!!settings.options.length && (s.benefitAllowed || s.actor.admin) && (
        <section>
          <header>
            <h2>{settings.benefit}</h2>
            <span className="hr-pill">
              {sealed
                ? t("Zapisy zamknięte", "Enrolment closed")
                : t("Zapisy do", "Closes at")}{" "}
              · {s.cutoff.replace("T", " ")}
            </span>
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
              <button
                disabled={sealed}
                onClick={async () => run({ type: "benefit", value: option })}
              >
                {t("Zapisz wybór", "Save choice")}
              </button>
            </div>
          )}
          {s.actor.admin && (
            <>
              <p>
                {t("Deklaracje", "Declarations")} ·{" "}
                {m.benefits.filter(x => x.value).length}
              </p>
              <button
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
                {w.name} · CSV
              </button>
            </>
          )}
        </section>
      )}
      {!!settings.spots && (
        <section>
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
              <button
                className="hr-primary"
                onClick={async () =>
                  run({ type: "parking", date, night, release: false })
                }
              >
                {t("Zarezerwuj miejsce", "Reserve space")}
              </button>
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
                <button
                  onClick={async () =>
                    run({
                      type: "parking",
                      date: r.date,
                      night: false,
                      release: true,
                    })
                  }
                >
                  {t("Zwolnij miejsce", "Release space")}
                </button>
              )}
            </div>
          ))}
        </section>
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
          <button onClick={async () => save("csv")}>CSV</button>
          <button onClick={async () => save("xlsx")}>XLSX</button>
          {(!closed || s.actor.admin) && (
            <button onClick={() => setClose(true)}>
              {closed
                ? t("Otwórz ponownie", "Reopen period")
                : t("Zamknij okres", "Close period")}
            </button>
          )}
        </div>
      </header>
      <div className="hr-scroll">
        <table>
          <thead>
            <tr>
              {columns.map(x => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={s.people[i].id}>
                {r.map((v, j) => (
                  <td key={columns[j]}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section>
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
            <button
              disabled={closed}
              onClick={() => {
                setEditing(a.id);
                setActual(a.actual ?? lengthOf(a, zone));
              }}
            >
              {t("Wpisz czas", "Record time")}
            </button>
          </div>
        ))}
      </section>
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
