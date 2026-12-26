import { useState } from "react";

import type { Leave, Shift, Command } from "../model";

import { add, monthOf, lastDay } from "../calendar";
import {
  Field,
  Form,
  PersonName,
  useClock,
  type Panel,
  useText,
  duration,
} from "./shared";

export const Requests = ({ s, month, manage, run, focus }: Panel) => {
  const t = useText(),
    me = s.actor.person;
  const [person, setPerson] = useState(manage ? s.people[0]?.id : me),
    [start, setStart] = useState(
      monthOf(s.today) === month ? s.today : month + "-01",
    ),
    [end, setEnd] = useState(start),
    [unit, setUnit] = useState<"days" | "hours">("days"),
    [hours, setHours] = useState(1);
  const [open, setOpen] = useState(false),
    [preview, setPreview] = useState<Leave>(),
    [kind, setKind] = useState(""),
    [selected, setSelected] = useState<Leave>(),
    [reason, setReason] = useState(""),
    [paper, setPaper] = useState(false);
  const hourlyChoices = new Set(s.hourlyChoices);
  const eligible = new Set(s.eligible),
    approvable = new Set(s.canApprove);
  const types = s.policies.filter(p => person !== me || eligible.has(p.id)),
    policy = types.find(x => x.id === kind) ?? types[0];
  const request = (test: boolean): Command => ({
    type: "leave",
    kind: policy.id,
    start,
    end,
    minutes: 60 * hours,
    unit,
    person,
    source: person === me ? "self" : paper ? "paper" : "phone",
    preview: test,
  });
  const labels = {
    pending: t("Do decyzji", "Pending"),
    second: t("Do kadr", "Second review"),
    approved: t("Przyjęty", "Approved"),
    cancel: t("Prośba o anulowanie", "Cancellation requested"),
    cancelled: t("Anulowany", "Cancelled"),
    rejected: t("Odrzucony", "Rejected"),
  };
  const totals = (l: Leave) => (
    <p>
      {l.estimate ? t("Szacunek", "Estimate") : t("Rozliczenie", "Charge")} ·{" "}
      {l.days} {t("dni", "days")} · {duration(l.minutes)}{" "}
      {l.notice && l.notice < l.created && l.status === "pending"
        ? t(" · Po terminie", " · Late")
        : ""}
    </p>
  );
  return (
    <>
      <header>
        <h2>{t("Urlopy i nieobecności", "Leave & absences")}</h2>
        <button
          disabled={!person || !types.length}
          className="hr-primary"
          onClick={() => {
            setPreview(undefined);
            setOpen(true);
          }}
        >
          {manage
            ? t("Zarejestruj nieobecność", "Record absence")
            : t("Złóż wniosek", "Request leave")}
        </button>
      </header>
      {!manage && (
        <div className="hr-cards">
          {types
            .filter(x => x.unit !== "none")
            .map(k => (
              <section key={k.id}>
                <span>{k.name}</span>
                <b>
                  {k.unit === "hours" || hourlyChoices.has(k.id)
                    ? duration(Math.round(s.balances[k.id + "hours"] * 60))
                    : String(s.balances[k.id + "days"]) +
                      " " +
                      t("dni", "days")}
                </b>
                <small>
                  {t(
                    "Pozostało po rezerwacjach",
                    "Remaining after reservations",
                  )}
                </small>
              </section>
            ))}
        </div>
      )}
      {!s.leaves.length && (
        <section>
          {t("Nie ma wniosków w tym miesiącu.", "No requests for this month.")}
        </section>
      )}
      {[...s.leaves]
        .sort(
          (a, b) =>
            Number(b.id === focus) - Number(a.id === focus) ||
            a.start.localeCompare(b.start),
        )
        .map(l => (
          <section key={l.id}>
            <header>
              <PersonName
                name={s.people.find(p => p.id === l.person)?.name ?? "—"}
              />
              <span className="hr-pill">{labels[l.status]}</span>
            </header>
            <div className="hr-line">
              <strong>{l.policy.name}</strong>
              <span>
                {l.start} – {l.end}
              </span>
              {totals(l)}
            </div>
            {l.reason && <p>{l.reason}</p>}
            {manage && (
              <>
                <small>
                  {t("Termin decyzji", "Decision by")} · {l.due} · {l.source}
                </small>
                {s.impact[l.id]?.map(x => (
                  <div
                    key={x.date + x.code}
                    className={
                      "hr-line " +
                      (x.after < x.min || x.missing ? "hr-warn" : "")
                    }
                  >
                    <strong>
                      {x.date} · {x.code}
                    </strong>
                    <span>
                      {x.before} → {x.after} / {x.min} {x.missing}
                    </span>
                  </div>
                ))}
              </>
            )}
            <div className="hr-row">
              {manage &&
                approvable.has(l.id) &&
                ["second", "pending", "cancel"].includes(l.status) && (
                  <>
                    <button
                      className="hr-primary"
                      onClick={async () =>
                        run({
                          type: "decision",
                          id: l.id,
                          operation: "approve",
                          reason: "",
                        })
                      }
                    >
                      {l.status === "cancel"
                        ? t("Anuluj urlop", "Approve cancellation")
                        : t("Akceptuj wniosek", "Approve request")}
                    </button>
                    <button
                      onClick={() => {
                        setReason("");
                        setSelected(l);
                      }}
                    >
                      {t("Odrzuć wniosek", "Decline request")}
                    </button>
                  </>
                )}
              {manage && l.estimate && approvable.has(l.id) && (
                <button
                  onClick={async () =>
                    run({
                      type: "decision",
                      id: l.id,
                      operation: "reconcile",
                      reason: "",
                    })
                  }
                >
                  {t("Przelicz z grafiku", "Recalculate")}
                </button>
              )}
              {me === l.person &&
                ["second", "pending", "approved"].includes(l.status) && (
                  <button
                    onClick={async () =>
                      run({
                        type: "decision",
                        id: l.id,
                        operation: "cancel",
                        reason: "",
                      })
                    }
                  >
                    {l.status === "approved"
                      ? t("Poproś o anulowanie", "Request cancellation")
                      : t("Wycofaj wniosek", "Withdraw request")}
                  </button>
                )}
            </div>
          </section>
        ))}
      {selected && (
        <Form
          title={t("Odrzuć wniosek", "Decline request")}
          close={() => setSelected(undefined)}
          save={async () =>
            run({
              type: "decision",
              id: selected.id,
              operation: "reject",
              reason,
            })
          }
        >
          <Field
            label={t("Powód", "Reason")}
            value={reason}
            on={setReason}
            required
          />
        </Form>
      )}
      {open && (
        <Form
          title={t("Nowa nieobecność", "New absence")}
          close={() => setOpen(false)}
          button={
            preview
              ? t("Wyślij wniosek", "Send request")
              : t("Sprawdź wniosek", "Check request")
          }
          save={async () => {
            if (preview) return run(request(false));
            if (!policy) return;
            const v = await run(request(true));
            setPreview(v?.leaves.at(-1));
            return false;
          }}
        >
          {preview ? (
            <>
              <strong>
                {preview.policy.name} · {preview.start} – {preview.end}
              </strong>
              {totals(preview)}
              <p>
                {t("Zgłoś do", "Request by")} {preview.notice} ·{" "}
                {t("Decyzja do", "Decision by")} {preview.due}
              </p>
              <p>{labels[preview.status]}</p>
              <button type="button" onClick={() => setPreview(undefined)}>
                {t("Zmień dane", "Edit details")}
              </button>
            </>
          ) : (
            <>
              {manage && (
                <Field
                  label={t("Pracownik", "Employee")}
                  value={person}
                  on={setPerson}
                  choices={s.people.map(p => [p.id, p.name])}
                />
              )}
              {person !== me && (
                <Field
                  label={t("Źródło", "Source")}
                  value={paper ? "paper" : "phone"}
                  choices={[
                    ["phone", t("Telefon", "Phone")],
                    ["paper", t("Papier", "Paper")],
                  ]}
                  on={v => setPaper(v === "paper")}
                />
              )}
              <Field
                label={t("Rodzaj", "Type")}
                value={policy?.id ?? ""}
                choices={types.map(p => [p.id, p.name])}
                on={setKind}
              />
              <div className="hr-pair">
                <Field
                  label={t("Od", "From")}
                  type="date"
                  min={month + "-01"}
                  max={lastDay(month)}
                  value={start}
                  on={v => {
                    setStart(v);
                    if (v > end) setEnd(v);
                  }}
                />
                <Field
                  label={t("Do", "Through")}
                  type="date"
                  min={start}
                  max={start ? add(start, 91) : undefined}
                  value={end}
                  on={setEnd}
                />
              </div>
              {policy?.unit === "choice" && (
                <>
                  <Field
                    label={t("Sposób rozliczenia", "Unit")}
                    value={unit}
                    choices={[
                      ["days", t("Dni", "Days")],
                      ["hours", t("Godziny", "Hours")],
                    ]}
                    on={v => setUnit(v === "hours" ? "hours" : "days")}
                  />
                  {unit === "hours" && (
                    <Field
                      label={t("Godziny", "Hours")}
                      value={hours}
                      type="number"
                      min={1}
                      max={16}
                      on={v => setHours(+v)}
                    />
                  )}
                </>
              )}
            </>
          )}
        </Form>
      )}
    </>
  );
};

export const Swaps = ({ s, m, run, manage, focus }: Panel) => {
  const t = useText(),
    me = s.actor.person,
    find = (id: string) => s.people.find(p => p.id === id)?.name;
  const now = useClock();
  const deadline = new Intl.DateTimeFormat(t("pl-PL", "en-GB"), {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: s.settings.zone,
  });
  const [slot, setSlot] = useState<Shift | undefined>(() =>
      m.live.find(a => a.id === focus),
    ),
    [target, setTarget] = useState(""),
    [other, setOther] = useState(""),
    [hours, setHours] = useState(2);
  const shifts = m.live
    .filter(x => x.date >= s.today && (manage || x.person === me))
    .sort((a, b) => a.date.localeCompare(b.date));
  const blocked = (x: Shift) => s.blocked.includes(x.id);
  const details = (x: Shift) =>
    x.date + " · " + x.code + " · " + x.start + " – " + x.end;
  const offline = new Set(s.offlineTargets);
  const candidates =
    slot && s.available[slot.id] ? new Set(s.available[slot.id]) : undefined;
  const options = s.people.filter(
    p => slot && p.id !== slot.person && (!candidates || candidates.has(p.id)),
  );
  return (
    <>
      <h2>{t("Zastępstwa i zamiany", "Cover & swaps")}</h2>
      {m.offers
        .filter(o => ["asked", "ready"].includes(o.status))
        .map(o => {
          const x = m.live.find(x => x.id === o.first),
            b = m.live.find(x => x.id === o.other);
          if (!x) return null;
          const reply = async (
            operation:
              | "accept"
              | "decline"
              | "confirm"
              | "phoneAccept"
              | "phoneDecline",
          ) => run({ type: "offer", id: o.id, operation });
          return (
            <section key={o.id}>
              <h3>
                {find(o.owner)} → {find(o.target)}
              </h3>
              <p>
                {details(x)} {b && " ⇄ " + details(b)}
              </p>
              <small>{deadline.format(new Date(o.deadline))}</small>
              <div className="hr-row">
                {Date.parse(o.deadline) < now ? (
                  t("Wygasło", "Expired")
                ) : o.status === "ready" ? (
                  manage ? (
                    <button
                      className="hr-primary"
                      onClick={async () => reply("confirm")}
                    >
                      {t("Zatwierdź zamianę", "Confirm change")}
                    </button>
                  ) : (
                    t("Oczekuje na zgodę", "Pending approval")
                  )
                ) : manage && offline.has(o.target) ? (
                  <>
                    <span>
                      {t(
                        "Brak konta. Zapisz odpowiedź po rozmowie telefonicznej.",
                        "Offline employee. Record the reply after calling.",
                      )}
                    </span>
                    <button onClick={async () => reply("phoneAccept")}>
                      {t("Potwierdzono telefonicznie", "Accepted by phone")}
                    </button>
                    <button onClick={async () => reply("phoneDecline")}>
                      {t("Odmowa telefoniczna", "Declined by phone")}
                    </button>
                  </>
                ) : o.target === me ? (
                  <>
                    <button onClick={async () => reply("accept")}>
                      {t("Przyjmij dyżur", "Accept shift")}
                    </button>
                    <button onClick={async () => reply("decline")}>
                      {t("Odmów", "Decline")}
                    </button>
                  </>
                ) : (
                  t("Oczekiwanie na odpowiedź", "Awaiting response")
                )}
              </div>
            </section>
          );
        })}
      <section>
        {!shifts.length && (
          <p>{t("Brak nadchodzących dyżurów.", "No upcoming shifts.")}</p>
        )}
        {shifts
          .sort((a, b) => Number(blocked(b)) - Number(blocked(a)))
          .map(a => (
            <div
              className={"hr-line " + (blocked(a) ? "hr-warn" : "")}
              key={a.id}
            >
              <strong>{details(a)}</strong>
              <span>{find(a.person)}</span>
              <button
                onClick={() => {
                  setSlot(a);
                  setTarget("");
                  setOther("");
                }}
              >
                {blocked(a)
                  ? t("Znajdź zastępstwo", "Find cover")
                  : t("Zamień dyżur", "Exchange shift")}
              </button>
            </div>
          ))}
      </section>
      {slot && (
        <Form
          title={details(slot)}
          close={() => setSlot(undefined)}
          button={t("Wyślij zaproszenie", "Send invitation")}
          save={async () =>
            target &&
            run({
              type: "invite",
              target,
              other: other || null,
              id: slot.id,
              deadline: new Date(Date.now() + hours * 3600000).toISOString(),
            })
          }
        >
          {!options.length ? (
            <p role="alert">
              {t(
                "Brak dostępnych osób. Skontaktuj się z przełożonym.",
                "No eligible colleagues. Contact your supervisor.",
              )}
            </p>
          ) : (
            <>
              <Field
                label={t("Osoba zastępująca", "Covering employee")}
                value={target}
                on={v => {
                  setTarget(v);
                  setOther("");
                }}
                choices={[
                  ["", t("Wybierz osobę", "Select employee")],
                  ...options.map(p => [
                    p.id,
                    p.name +
                      (offline.has(p.id) ? t(" · telefon", " · phone") : "") +
                      (manage ? " · " + duration(s.totals[p.id]) : ""),
                  ]),
                ]}
              />
              {!blocked(slot) && (
                <Field
                  label={t("Dyżur w zamian", "Return shift")}
                  value={other}
                  on={setOther}
                  choices={[
                    ["", t("Bez wymiany", "Cover only")],
                    ...m.live
                      .filter(
                        x =>
                          x.person === target &&
                          x.date >= s.today &&
                          !blocked(x),
                      )
                      .map(x => [x.id, details(x)]),
                  ]}
                />
              )}
              <Field
                label={t("Czas na odpowiedź (h)", "Response window (h)")}
                value={hours}
                type="number"
                min={1}
                max={72}
                on={v => setHours(+v)}
              />
            </>
          )}
        </Form>
      )}
    </>
  );
};
