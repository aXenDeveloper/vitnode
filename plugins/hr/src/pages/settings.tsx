import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { toast } from "sonner";

import type { Person, Ward, Policy } from "../model";

import { person, newWard, policy } from "../defaults";
import { type Panel, Field, Form, Toggle, PersonName, useText } from "./shared";
const words = (s: string) =>
  s
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);
const ids = (s: string) => words(s).map(Number);
const toggle = (v: string[], id: string, on: boolean) =>
  on ? [...new Set([...v, id])] : v.filter(x => x !== id);
// Keep row identity while editing codes and reordering or removing adjacent rows.
// Symbol keys stay local to the editor and are omitted by JSON serialisation.
const editorKey = Symbol("editorKey");
const editable = <T extends object>(row: T) => ({
  ...row,
  [editorKey]: crypto.randomUUID(),
});
const editPerson = (x: Person) => ({ ...x, skills: x.skills.map(editable) });
const editTeam = (x: Ward) => ({ ...x, shifts: x.shifts.map(editable) });
const editPolicy = (x: Policy) => ({ ...x, rules: x.rules.map(editable) });
const Settings = ({
  s,
  w,
  month,
  people,
  run,
}: Panel & { people: boolean }) => {
  const t = useText();
  const [p, edit] = useState<ReturnType<typeof editPerson>>(),
    [ward, setWard] = useState<ReturnType<typeof editTeam>>(),
    [policyValue, setPolicy] = useState<ReturnType<typeof editPolicy>>(),
    [mode, open] = useState(""),
    [changes, set] = useState<typeof s.settings>();
  const [pool, setPool] = useState("annual"),
    [amount, setAmount] = useState(0),
    [why, setWhy] = useState(""),
    [account, setAccount] = useState({ name: "", email: "", password: "" }),
    [csv, setCsv] = useState<Person[]>([]);
  const close = () => {
    open("");
    set(undefined);
    edit(undefined);
    setAccount({ name: "", email: "", password: "" });
  };
  const employee = (x: Person, action = "edit") => {
    edit(editPerson(x));
    open(action);
  };
  const k = policyValue;
  const memberships = new Set(p?.wards),
    managing = new Set(p?.lead),
    appliesTo = new Set(k?.wards);
  const settings = changes ?? s.settings;
  const create = async () => {
    if (!p) return;
    const r = await fetcher({
      plugin: "@vitnode/core",
      method: "post",
      module: "admin/users",
      path: "/create",
      args: { body: account },
    });
    if (r.status !== 201) {
      toast.error(
        t(
          "Nie udało się utworzyć konta. Sprawdź dane i uprawnienia.",
          "Check account details and permissions.",
        ),
      );
      return;
    }
    const user = (await r.json()).id;
    employee({ ...p, user });
    setAccount({ name: "", email: "", password: "" });
    toast.success(
      t(
        "Konto utworzone. Zapisz powiązanie.",
        "Account created. Save the link.",
      ),
    );
    return false;
  };
  const newTeam = (office: boolean) => setWard(editTeam(newWard(office)));
  const roles = (label: string, value: number[], on: (a: number[]) => void) => (
    <List
      label={label + " · ID"}
      value={value.join(",")}
      on={v => on(ids(v))}
    />
  );
  return (
    <>
      {!people ? (
        <>
          <section>
            <header>
              <h2>{t("Oddziały i zmiany", "Teams & shifts")}</h2>
              <div className="hr-row">
                <button onClick={() => newTeam(true)}>
                  {t("Dodaj biuro", "Add office")}
                </button>
                <button className="hr-primary" onClick={() => newTeam(false)}>
                  {t("Dodaj oddział", "Add ward")}
                </button>
              </div>
            </header>
            {s.wards.map(x => (
              <div key={x.id} className="hr-line">
                <strong>{x.name}</strong>
                <span>
                  {x.shifts
                    .map(k => k.code + " · " + k.start + "–" + k.end)
                    .join(" / ")}
                </span>
                <button onClick={() => setWard(editTeam(x))}>
                  {t("Edytuj oddział", "Edit team")}
                </button>
              </div>
            ))}
          </section>
          {w && (
            <>
              <section>
                <header>
                  <h2>{t("Zasady nieobecności", "Absence policies")}</h2>
                  <button
                    onClick={() =>
                      setPolicy(
                        editPolicy(policy(crypto.randomUUID(), "", "days", 0)),
                      )
                    }
                  >
                    {t("Dodaj rodzaj", "Add policy")}
                  </button>
                </header>
                {s.policies.map(x => (
                  <div key={x.id} className="hr-line">
                    <strong>{x.name}</strong>
                    <span>
                      {x.limit} · {x.unit} · {t("Reguły", "Rules")}{" "}
                      {x.rules.length}
                    </span>
                    <button onClick={() => setPolicy(editPolicy(x))}>
                      {t("Edytuj zasady", "Edit rules")}
                    </button>
                  </div>
                ))}
              </section>
              <section>
                <header>
                  <h2>{t("Usługi i terminy", "Services & deadlines")}</h2>
                  <button onClick={() => open("services")}>
                    {t("Skonfiguruj usługi", "Configure services")}
                  </button>
                </header>
                <p>
                  {settings.zone} · {settings.benefit} · Parking (
                  {settings.spots})
                </p>
              </section>
              <details>
                <summary>{t("Historia zmian", "Audit history")}</summary>
                {s.history.map(x => (
                  <div className="hr-line" key={x.id}>
                    {x.at.slice(0, 16)} · #{x.actor} · {x.action} ·{" "}
                    {x.subject.slice(0, 7)}
                  </div>
                ))}
              </details>
            </>
          )}
        </>
      ) : (
        <>
          <header>
            <h2>
              {t("Pracownicy", "Employees")} · {s.people.length}
            </h2>
            <div className="hr-row">
              <button
                onClick={() => {
                  setCsv([]);
                  open("csv");
                }}
              >
                Import CSV
              </button>
              <button
                className="hr-primary"
                onClick={() => employee(person(w.id, month + "-01"))}
              >
                {t("Dodaj pracownika", "Add employee")}
              </button>
            </div>
          </header>
          <section>
            {s.people.map(x => (
              <div className="hr-line" key={x.id}>
                <PersonName name={x.name} />
                <span>
                  {x.number} · {x.position} · {x.fte}%
                </span>
                <small>
                  {x.user ? "#" + String(x.user) : t("Bez konta", "No account")}
                </small>
                {!x.user && (
                  <button onClick={() => employee(x, "account")}>
                    {t("Utwórz konto", "Create account")}
                  </button>
                )}
                <button onClick={() => employee(x, "balance")}>
                  {t("Saldo", "Balance")}
                </button>
                <button onClick={() => employee(x)}>
                  {t("Edytuj", "Edit")}
                </button>
              </div>
            ))}
          </section>
        </>
      )}
      {mode === "account" && p && (
        <Form
          title={t("Nowe konto", "New account") + " · " + p.name}
          close={close}
          save={create}
          button={t("Utwórz konto", "Create account")}
        >
          <Field
            label={t("Nazwa użytkownika", "Username")}
            value={account.name}
            on={name => setAccount({ ...account, name })}
            required
          />
          <Field
            label="E-mail"
            type="email"
            value={account.email}
            on={email => setAccount({ ...account, email })}
            required
          />
          <Field
            label={t("Hasło", "Password")}
            type="password"
            value={account.password}
            on={password => setAccount({ ...account, password })}
            required
          />
        </Form>
      )}
      {mode === "balance" && p && (
        <Form
          title={p.name + " · " + month.slice(0, 4)}
          close={close}
          save={async () =>
            run({
              type: "adjust",
              person: p.id,
              pool,
              value: amount,
              reason: why,
            })
          }
        >
          <Field
            label={t("Pula", "Pool")}
            choices={s.policies.map(x => [x.id, x.name + " · " + x.unit])}
            value={pool}
            on={setPool}
          />
          <Field
            label={t("Korekta (+/−)", "Adjustment (+/−)")}
            type="number"
            value={amount}
            on={v => setAmount(+v)}
          />
          <Field
            label={t("Powód", "Reason")}
            value={why}
            on={setWhy}
            required
          />
          {s.adjustments
            .filter(a => a.person === p.id && a.pool === pool)
            .map(a => (
              <small key={a.id}>
                {a.year} · {a.reason} · {a.value}
              </small>
            ))}
        </Form>
      )}
      {mode === "csv" && (
        <Form
          title="Import CSV"
          close={close}
          save={async () => csv.length && run({ type: "people", values: csv })}
        >
          <label>
            {t(
              "Numer;Imię i nazwisko;Stanowisko (bez nagłówka)",
              "Number;Full name;Position (no header)",
            )}
            <input
              type="file"
              accept=".csv"
              onChange={async e => {
                const f = e.target.files?.[0];
                if (!f || f.size > 200000) return;
                setCsv(
                  (await f.text())
                    .trim()
                    .split(/\r?\n/)
                    .map(line => {
                      const [number, name, position] = line.split(";");
                      return {
                        ...person(w.id, month + "-01"),
                        number,
                        name: name ?? "",
                        position: position ?? "RN",
                      };
                    }),
                );
              }}
            />
          </label>
          {csv.map(x => (
            <p key={x.id}>
              {x.number} · {x.name} · {x.position}
              {!x.name ||
              csv.filter(y => y.number === x.number).length > 1 ||
              s.people.some(y => y.number === x.number)
                ? " ⚠"
                : ""}
            </p>
          ))}
        </Form>
      )}
      {mode === "edit" && p && (
        <Form
          title={p.name || t("Nowy pracownik", "New employee")}
          close={close}
          save={async () => run({ type: "people", values: [p] })}
        >
          <Field
            label={t("Imię i nazwisko", "Full name")}
            value={p.name}
            on={name => edit({ ...p, name })}
            required
          />
          <div className="hr-pair">
            <Field
              label={t("Numer pracownika", "Employee number")}
              value={p.number}
              on={number => edit({ ...p, number })}
              required
            />
            <Field
              type="number"
              label={t("ID konta (opcjonalne)", "Account ID (optional)")}
              value={p.user ?? ""}
              on={v => edit({ ...p, user: +v || null })}
            />
          </div>
          <div className="hr-pair">
            <Field
              label={t("Stanowisko", "Position")}
              value={p.position}
              on={position => edit({ ...p, position })}
            />
            <Field
              label={t("Umowa", "Contract")}
              value={p.contract}
              on={contract => edit({ ...p, contract })}
            />
          </div>
          <div className="hr-pair">
            <Field
              label={t("Od", "From")}
              type="date"
              value={p.start}
              on={start => edit({ ...p, start })}
            />
            <Field
              label={t("Do", "Through")}
              type="date"
              value={p.end ?? ""}
              on={v => edit({ ...p, end: v || null })}
            />
          </div>
          {s.wards.map(a => (
            <div key={a.id} className="hr-pair">
              <Toggle
                label={a.name}
                checked={memberships.has(a.id)}
                on={b =>
                  edit({
                    ...p,
                    wards: toggle(p.wards, a.id, b),
                    lead: b ? p.lead : p.lead.filter(x => x !== a.id),
                  })
                }
              />
              {memberships.has(a.id) && (
                <Toggle
                  label={t("Zarządza oddziałem", "Manages team")}
                  checked={managing.has(a.id)}
                  on={b => edit({ ...p, lead: toggle(p.lead, a.id, b) })}
                />
              )}
            </div>
          ))}
          <div className="hr-pair">
            {(
              [
                ["fte", t("Etat (%)", "FTE (%)")],
                ["minutes", t("Norma (min)", "Daily target (min)")],
                ["rest", t("Odpoczynek (min)", "Daily rest (min)")],
                ["weekly", t("Odpoczynek tygodniowy (h)", "Weekly rest (h)")],
                ["cap", t("Limit w miesiącu (h)", "Monthly limit (h)")],
              ] as const
            ).map(([field, label]) => (
              <Field
                key={field}
                label={label}
                value={p[field]}
                type="number"
                on={v => edit({ ...p, [field]: +v })}
              />
            ))}
          </div>
          <List
            label={t(
              "Kody zmian (puste = wszystkie)",
              "Shift codes (empty = all)",
            )}
            value={p.allowed.join(",")}
            on={v => edit({ ...p, allowed: words(v) })}
          />
          {!p.user &&
            roles(
              t("Role HR bez konta", "Offline HR roles"),
              p.profile,
              profile => edit({ ...p, profile }),
            )}
          {p.skills.map((skill, i) => (
            <div className="hr-row" key={skill[editorKey]}>
              <Field
                label={t("Kwalifikacja", "Skill")}
                value={skill.name}
                on={name =>
                  edit({
                    ...p,
                    skills: p.skills.map((x, j) =>
                      i === j ? { ...x, name } : x,
                    ),
                  })
                }
              />
              <Field
                label={t("Ważna do", "Valid to")}
                type="date"
                value={skill.until ?? ""}
                on={v =>
                  edit({
                    ...p,
                    skills: p.skills.map((x, j) =>
                      i === j ? { ...x, until: v || null } : x,
                    ),
                  })
                }
              />
              <button
                type="button"
                onClick={() =>
                  edit({ ...p, skills: p.skills.filter((_, j) => i !== j) })
                }
                aria-label={
                  t("Usuń kwalifikację", "Remove skill") + " " + skill.name
                }
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              edit({
                ...p,
                skills: [...p.skills, editable({ name: "", until: null })],
              })
            }
          >
            {t("Dodaj kwalifikację", "Add skill")}
          </button>
        </Form>
      )}
      {ward && (
        <Form
          title={t("Oddział i zmiany", "Team & shifts")}
          close={() => setWard(undefined)}
          save={async () => run({ type: "ward", value: ward })}
        >
          <Field
            label={t("Nazwa", "Name")}
            value={ward.name}
            on={name => setWard({ ...ward, name })}
            required
          />
          <Field
            label={t(
              "Preferencje do dnia poprzedniego miesiąca",
              "Preference cutoff day in previous month",
            )}
            value={ward.requestDay}
            type="number"
            min={1}
            max={28}
            on={v => setWard({ ...ward, requestDay: +v })}
          />
          <Field
            label={t("Zastępca", "Deputy")}
            value={ward.deputy ?? ""}
            choices={[["", "—"], ...s.people.map(p => [p.id, p.name])]}
            on={v => setWard({ ...ward, deputy: v || null })}
          />
          {ward.deputy && (
            <div className="hr-pair">
              <Field
                label={t("Od", "From")}
                type="date"
                value={ward.from ?? ""}
                on={v => setWard({ ...ward, from: v })}
              />
              <Field
                label={t("Do", "Through")}
                type="date"
                value={ward.until ?? ""}
                on={v => setWard({ ...ward, until: v })}
              />
            </div>
          )}
          <List
            label={t("Święta (RRRR-MM-DD)", "Holidays (YYYY-MM-DD)")}
            value={ward.holidays.join(",")}
            on={v => setWard({ ...ward, holidays: words(v) })}
          />
          {ward.shifts.map((a, i) => {
            const update = (d: Partial<typeof a>) =>
              setWard({
                ...ward,
                shifts: ward.shifts.map((x, j) =>
                  j === i ? { ...x, ...d } : x,
                ),
              });
            return (
              <section key={a[editorKey]}>
                <div className="hr-pair">
                  <Field
                    label={t("Kod", "Code")}
                    value={a.code}
                    on={code => update({ code })}
                  />
                  <Field
                    label={t("Min. obsada", "Minimum staffing")}
                    type="number"
                    value={a.minimum}
                    on={v => update({ minimum: +v })}
                  />
                  <Field
                    label={t("Od", "From")}
                    type="time"
                    value={a.start}
                    on={start => update({ start })}
                  />
                  <Field
                    label={t("Do", "Through")}
                    type="time"
                    value={a.end}
                    on={end => update({ end })}
                  />
                  <Field
                    label={t("Kwalifikacja", "Skill")}
                    value={a.skill}
                    on={skill => update({ skill })}
                  />
                  <Field
                    label={t("Wymagana liczba", "Required count")}
                    value={a.qualified}
                    type="number"
                    on={v => update({ qualified: +v })}
                  />
                </div>
                <List
                  label={t(
                    "Dni tygodnia (0 = niedziela)",
                    "Weekdays (0 = Sunday)",
                  )}
                  value={a.weekdays.join(",")}
                  on={v => update({ weekdays: ids(v) })}
                />
                <Toggle
                  label={t(
                    "Zezwól na wybór miejsca pracy",
                    "Allow location choice",
                  )}
                  checked={a.remote}
                  on={remote => update({ remote })}
                />
                <button
                  type="button"
                  disabled={ward.shifts.length === 1}
                  onClick={() =>
                    setWard({
                      ...ward,
                      shifts: ward.shifts.filter((_, j) => i !== j),
                    })
                  }
                >
                  {t("Usuń zmianę", "Remove shift")}
                </button>
              </section>
            );
          })}
          <button
            type="button"
            onClick={() =>
              setWard({
                ...ward,
                shifts: [
                  ...ward.shifts,
                  editable({ ...newWard().shifts[0], code: "" }),
                ],
              })
            }
          >
            {t("Dodaj zmianę", "Add shift")}
          </button>
        </Form>
      )}
      {k && (
        <Form
          title={t("Zasady nieobecności", "Absence policy")}
          close={() => setPolicy(undefined)}
          save={async () => run({ type: "policy", value: k })}
        >
          <Field
            label={t("Nazwa", "Name")}
            value={k.name}
            on={name => setPolicy({ ...k, name })}
          />
          <div className="hr-pair">
            <Field
              label={t("Limit roczny", "Annual limit")}
              value={k.limit}
              type="number"
              on={v => setPolicy({ ...k, limit: +v })}
            />
            <Field
              label={t("Jednostka", "Unit")}
              value={k.unit}
              on={v => setPolicy({ ...k, unit: v as Policy["unit"] })}
              choices={[
                ["hours", t("Godziny", "Hours")],
                ["days", t("Dni", "Days")],
                ["choice", t("Wybór pracownika", "Employee choice")],
                ["none", t("Bez limitu", "Unlimited")],
              ]}
            />
          </div>
          <Field
            label={t("Pula wspólna", "Shared balance")}
            value={k.pool}
            choices={[
              [k.id, t("Osobna", "Independent")],
              ...s.policies
                .filter(x => x.id !== k.id && x.pool === x.id)
                .map(x => [x.id, x.name]),
            ]}
            on={pool => setPolicy({ ...k, pool })}
          />
          {roles(t("Role wnioskujące", "Applicant roles"), k.roles, r =>
            setPolicy({ ...k, roles: r }),
          )}
          {roles(
            t("Role zatwierdzające", "Reviewer roles"),
            k.approvers,
            approvers => setPolicy({ ...k, approvers }),
          )}
          {w &&
            s.wards.map(a => (
              <Toggle
                key={a.id}
                label={a.name}
                checked={appliesTo.has(a.id)}
                on={b => setPolicy({ ...k, wards: toggle(k.wards, a.id, b) })}
              />
            ))}
          <small>
            {t(
              "Puste listy dopuszczają wszystkie role lub oddziały.",
              "Empty lists allow all roles or teams.",
            )}
          </small>
          <Field
            label={t("Próg według", "Threshold basis")}
            value={k.basis}
            on={v => setPolicy({ ...k, basis: v as Policy["basis"] })}
            choices={[
              ["calendar", t("Dni kalendarzowe", "Calendar days")],
              ["working", t("Dni pracy", "Working days")],
              ["hours", t("Godziny", "Hours")],
            ]}
          />
          {k.rules.map((r, i) => {
            const update = (d: Partial<typeof r>) =>
              setPolicy({
                ...k,
                rules: k.rules.map((x, j) => (i === j ? { ...x, ...d } : x)),
              });
            return (
              <section key={r[editorKey]}>
                <div className="hr-pair">
                  <Field
                    label={t("Od (włącznie)", "Minimum length")}
                    type="number"
                    min={1}
                    value={r.min}
                    on={v => update({ min: +v })}
                  />
                  <Field
                    label={t("Zgłoś wcześniej o", "Advance notice")}
                    type="number"
                    value={r.notice}
                    on={v => update({ notice: +v })}
                  />
                  <Field
                    label={t("Jednostka", "Notice unit")}
                    value={r.unit}
                    choices={[
                      ["days", t("Dni", "Days")],
                      ["months", t("Miesiące", "Months")],
                    ]}
                    on={v => update({ unit: v as typeof r.unit })}
                  />
                  <Field
                    label={t("Decyzja (dni przed)", "Decision (days before)")}
                    type="number"
                    value={r.by}
                    on={v => update({ by: +v })}
                  />
                </div>
                <Field
                  label={t("Zatwierdzanie", "Approval")}
                  value={r.mode}
                  choices={[
                    [
                      "auto",
                      t("Automatycznie po kontroli", "Automatic if safe"),
                    ],
                    ["manager", t("Przełożony", "Supervisor")],
                    ["double", t("Przełożony i kadry", "Supervisor and HR")],
                    ["record", t("Tylko rejestracja", "Record only")],
                  ]}
                  on={v => update({ mode: v as typeof r.mode })}
                />
                {r.mode !== "record" &&
                  k.id !== "force" &&
                  k.id !== "urgent" && (
                    <Toggle
                      label={t(
                        "Zablokuj wnioski po terminie zgłoszenia",
                        "Block requests after the notice deadline",
                      )}
                      checked={!!r.strict}
                      on={strict => update({ strict })}
                    />
                  )}
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setPolicy({
                        ...k,
                        rules: k.rules.filter((_, j) => j !== i),
                      })
                    }
                  >
                    {t("Usuń próg", "Remove threshold")}
                  </button>
                )}
              </section>
            );
          })}
          <button
            type="button"
            onClick={() =>
              setPolicy({
                ...k,
                rules: [
                  ...k.rules,
                  editable({
                    ...k.rules[0],
                    min: k.rules[k.rules.length - 1].min + 1,
                  }),
                ],
              })
            }
          >
            {t("Dodaj próg", "Add threshold")}
          </button>
        </Form>
      )}
      {mode === "services" && (
        <Form
          title={t("Usługi", "Services")}
          close={close}
          save={async () => run({ type: "settings", value: settings })}
        >
          <Field
            label={t("Strefa czasowa", "Time zone")}
            value={settings.zone}
            on={zone => set({ ...settings, zone })}
          />
          <Field
            label={t("Miejsca parkingowe", "Parking spaces")}
            type="number"
            value={settings.spots}
            on={v => set({ ...settings, spots: +v })}
          />
          <List
            label={t("Miejsca pracy", "Locations")}
            value={settings.locations.join(",")}
            on={v => set({ ...settings, locations: words(v) })}
          />
          <Field
            label={t("Benefit", "Benefit")}
            value={settings.benefit}
            on={benefit => set({ ...settings, benefit })}
          />
          <List
            label={t("Warianty", "Options")}
            value={settings.options.join(",")}
            on={v => set({ ...settings, options: words(v) })}
          />
          {roles(t("Role", "Roles"), settings.benefitRoles, benefitRoles =>
            set({ ...settings, benefitRoles }),
          )}
          <Field
            label={t(
              "Limit miejsc (0 = bez limitu)",
              "Capacity (0 = unlimited)",
            )}
            type="number"
            value={settings.limit}
            on={v => set({ ...settings, limit: +v })}
          />
          <div className="hr-pair">
            <Field
              label={t("Dni przed miesiącem", "Days before month")}
              type="number"
              value={settings.cutoff}
              on={v => set({ ...settings, cutoff: +v })}
            />
            <Field
              label={t("Godzina zamknięcia", "Closing hour")}
              type="number"
              value={settings.hour}
              on={v => set({ ...settings, hour: +v })}
            />
          </div>
          <Toggle
            label={t("Odnawiaj co miesiąc", "Renew monthly")}
            checked={settings.renew}
            on={renew => set({ ...settings, renew })}
          />
        </Form>
      )}
    </>
  );
};
const List = ({
  label,
  value,
  on,
}: {
  label: string;
  value: string;
  on: (v: string) => void;
}) => (
  <label>
    {label}
    <input defaultValue={value} onChange={e => on(e.target.value)} />
  </label>
);
export default Settings;
