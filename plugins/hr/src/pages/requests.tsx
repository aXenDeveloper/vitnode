import {
  PlusIcon,
  CheckIcon,
  XIcon,
  ArrowsClockwiseIcon,
  ArrowUUpLeftIcon,
  PencilSimpleIcon,
  PhoneIcon,
  PhoneSlashIcon,
  ArrowsLeftRightIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";
import { useLocale } from "use-intl";

import type { Leave, Shift, Command } from "../model";

import { add, monthOf, lastDay } from "../calendar";
import {
  Section,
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
  const locale = useLocale();
  const dates = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const sources: Record<string, string> = {
    self: t("Portal pracownika", "Employee portal"),
    phone: t("Telefon", "Phone"),
    paper: t("Wniosek papierowy", "Paper form"),
  };
  const [person, setPerson] = useState(manage ? s.people[0]?.id : me),
    [start, setStart] = useState(
      monthOf(s.today) === month ? s.today : month + "-01",
    ),
    [end, setEnd] = useState(start),
    [unit, setUnit] = useState<"days" | "hours">("days"),
    [hours, setHours] = useState(1);
  const [filter, setFilter] = useState("all");
  const pending = (l: Leave) =>
    ["pending", "second", "cancel"].includes(l.status);
  const waiting = s.leaves.filter(pending).length;
  const visible = s.leaves.filter(
    l => filter === "all" || pending(l) === (filter === "pending"),
  );
  const [open, setOpen] = useState(focus === "new"),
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
        <Button
          size="sm"
          variant="default"
          disabled={!person || !types.length}

          onClick={() => {
            setPreview(undefined);
            setOpen(true);
          }}
        >
          <PlusIcon aria-hidden />
          {manage
            ? t("Zarejestruj nieobecność", "Record absence")
            : t("Złóż wniosek", "Request leave")}
        </Button>
      </header>
      {!manage && (
        <div className="hr-cards">
          {types
            .filter(x => x.unit !== "none")
            .map(k => (
              <Section key={k.id}>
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
              </Section>
            ))}
        </div>
      )}
      {s.leaves.length > 0 && (
        <div
          className="hr-row"
          role="group"
          aria-label={t("Status wniosku", "Request status")}
        >
          {[
            ["all", t("Wszystkie", "All"), String(s.leaves.length)],
            ["pending", t("Do decyzji", "Pending"), String(waiting)],
            [
              "closed",
              t("Rozpatrzone", "Reviewed"),
              String(s.leaves.length - waiting),
            ],
          ].map(([value, label, total]) => (
            <Button
              size="sm"
              key={value}
              variant={filter === value ? "secondary" : "ghost"}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
              <Badge variant="outline">{total}</Badge>
            </Button>
          ))}
        </div>
      )}
      {!visible.length && (
        <Section>
          {t("Brak wniosków w tym widoku.", "No matching requests.")}
        </Section>
      )}
      {visible
        .sort(
          (a, b) =>
            Number(b.id === focus) - Number(a.id === focus) ||
            Number(pending(b)) - Number(pending(a)) ||
            (pending(a)
              ? a.due.localeCompare(b.due)
              : a.start.localeCompare(b.start)),
        )
        .map(l => (
          <Section
            key={l.id}
            className={focus === l.id ? "ring-primary ring-2" : undefined}
          >
            <header>
              <PersonName
                name={s.people.find(p => p.id === l.person)?.name ?? "—"}
              />
              <Badge
                variant={
                  pending(l)
                    ? "warning"
                    : l.status === "approved"
                      ? "success"
                      : "secondary"
                }
              >
                {labels[l.status]}
              </Badge>
            </header>
            <div className="hr-line">
              <strong>{l.policy.name}</strong>
              <span>
                {dates.formatRange(new Date(l.start), new Date(l.end))}
              </span>
              {totals(l)}
            </div>
            {l.reason && <p>{l.reason}</p>}
            {manage && (
              <>
                <small>
                  {t("Termin decyzji", "Decision by")} · {l.due} ·{" "}
                  {sources[l.source] ?? l.source}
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
                      {dates.format(new Date(x.date))} · {x.code}
                    </strong>
                    <span>
                      {t("Obsada", "Staffing")} {x.before} → {x.after} · minimum{" "}
                      {x.min} {x.missing}
                    </span>
                  </div>
                ))}
              </>
            )}
            <div className="hr-row">
              {manage &&
                me !== l.person &&
                approvable.has(l.id) &&
                ["second", "pending", "cancel"].includes(l.status) && (
                  <>
                    <Button
                      size="sm"
                      variant="success"
                      onClick={async () =>
                        run({
                          type: "decision",
                          id: l.id,
                          operation: "approve",
                          reason: "",
                        })
                      }
                    >
                      <CheckIcon aria-hidden />
                      {l.status === "cancel"
                        ? t("Anuluj urlop", "Approve cancellation")
                        : t("Akceptuj wniosek", "Approve request")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setReason("");
                        setSelected(l);
                      }}
                    >
                      <XIcon aria-hidden />
                      {t("Odrzuć wniosek", "Decline request")}
                    </Button>
                  </>
                )}
              {manage && l.estimate && approvable.has(l.id) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () =>
                    run({
                      type: "decision",
                      id: l.id,
                      operation: "reconcile",
                      reason: "",
                    })
                  }
                >
                  <ArrowsClockwiseIcon aria-hidden weight="duotone" />
                  {t("Przelicz z grafiku", "Recalculate")}
                </Button>
              )}
              {me === l.person &&
                ["second", "pending", "approved"].includes(l.status) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () =>
                      run({
                        type: "decision",
                        id: l.id,
                        operation: "cancel",
                        reason: "",
                      })
                    }
                  >
                    <ArrowUUpLeftIcon aria-hidden weight="duotone" />
                    {l.status === "approved"
                      ? t("Poproś o anulowanie", "Request cancellation")
                      : t("Wycofaj wniosek", "Withdraw request")}
                  </Button>
                )}
            </div>
          </Section>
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
      {open && policy && person && (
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
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() => setPreview(undefined)}
              >
                <PencilSimpleIcon aria-hidden weight="duotone" />
                {t("Zmień dane", "Edit details")}
              </Button>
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
            <Section key={o.id}>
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
                    <Button
                      size="sm"
                      variant="default"

                      onClick={async () => reply("confirm")}
                    >
                      <CheckIcon aria-hidden />
                      {t("Zatwierdź zamianę", "Confirm change")}
                    </Button>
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
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => reply("phoneAccept")}
                    >
                      <PhoneIcon aria-hidden weight="duotone" />
                      {t("Potwierdzono telefonicznie", "Accepted by phone")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => reply("phoneDecline")}
                    >
                      <PhoneSlashIcon aria-hidden weight="duotone" />
                      {t("Odmowa telefoniczna", "Declined by phone")}
                    </Button>
                  </>
                ) : o.target === me ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => reply("accept")}
                    >
                      <CheckIcon aria-hidden />
                      {t("Przyjmij dyżur", "Accept shift")}
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={async () => reply("decline")}
                    >
                      <XIcon aria-hidden />
                      {t("Odmów", "Decline")}
                    </Button>
                  </>
                ) : (
                  t("Oczekiwanie na odpowiedź", "Awaiting response")
                )}
              </div>
            </Section>
          );
        })}
      <Section>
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
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSlot(a);
                  setTarget("");
                  setOther("");
                }}
              >
                <ArrowsLeftRightIcon aria-hidden weight="duotone" />
                {blocked(a)
                  ? t("Znajdź zastępstwo", "Find cover")
                  : t("Zamień dyżur", "Exchange shift")}
              </Button>
            </div>
          ))}
      </Section>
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
