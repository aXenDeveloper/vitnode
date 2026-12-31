import { useState } from "react";

interface Rule {
  action: string;
  trigger: "publish" | "idle";
  days: number;
}

export interface AutomationSettings {
  generation: string | null;
  actions: { key: string; label: string; labels?: Record<string, string> }[];
  rule: (Rule & { dueAt: string | null; lastRunAt: string | null }) | null;
}

/** One record's rule, rendered inside an existing edit form. */
export const AutomationView = ({
  data,
  locale,
  busy,
  onSave,
}: {
  data: AutomationSettings;
  locale: string;
  busy: boolean;
  onSave: (rule: Rule | null) => void;
}) => {
  const language = locale.split("-")[0] ?? "en";
  const pl = language === "pl";
  const [trigger, setTrigger] = useState<Rule["trigger"]>(
    data.rule?.trigger ?? "publish",
  );
  const [days, setDays] = useState(String(data.rule?.days ?? 30));
  const [action, setAction] = useState(data.rule?.action ?? "expire");
  const [expanded, setExpanded] = useState(data.rule !== null);
  const number = Number(days);
  const valid =
    Number.isInteger(number) &&
    number > 0 &&
    number <= 3650 &&
    data.actions.some(item => item.key === action);
  const same =
    trigger === data.rule?.trigger &&
    number === data.rule.days &&
    action === data.rule.action;
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const control =
    "bg-background text-foreground min-h-11 w-full min-w-0 rounded-xl border px-3 text-base";
  return (
    <section
      className="bg-card text-card-foreground flex min-w-0 flex-col gap-4 rounded-2xl border p-5 shadow-sm"
      aria-busy={busy}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {pl ? "Automatyzacja" : "Automation"}
        </h3>
        <span className="bg-secondary text-secondary-foreground rounded-full px-3 py-1 text-sm font-medium">
          {data.rule ? (pl ? "Włączona" : "Enabled") : pl ? "Wyłączona" : "Off"}
        </span>
      </div>
      {!expanded ? (
        <button
          type="button"
          className="min-h-11 self-start rounded-xl border px-4 text-sm font-medium"
          onClick={() => setExpanded(true)}
        >
          + {pl ? "Dodaj regułę" : "Add rule"}
        </button>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            <label className="flex min-w-0 flex-1 basis-52 flex-col gap-2 text-sm font-medium">
              {pl ? "Zdarzenie" : "Start timer"}
              <select
                className={control}
                value={trigger}
                disabled={busy}
                onChange={event =>
                  setTrigger(event.target.value === "idle" ? "idle" : "publish")
                }
              >
                <option value="publish">
                  {pl ? "Po publikacji" : "After publishing"}
                </option>
                <option value="idle">
                  {pl ? "Po ostatniej zmianie" : "After last shared edit"}
                </option>
              </select>
            </label>
            <label className="flex min-w-0 flex-1 basis-24 flex-col gap-2 text-sm font-medium">
              {pl ? "Dni" : "Days"}
              <input
                inputMode="numeric"
                className={control}
                value={days}
                aria-invalid={!valid}
                disabled={busy}
                onChange={event =>
                  setDays(event.target.value.replace(/\D/g, "").slice(0, 4))
                }
              />
            </label>
            <label className="flex min-w-0 flex-1 basis-44 flex-col gap-2 text-sm font-medium">
              {pl ? "Działanie" : "Action"}
              <select
                className={control}
                value={action}
                disabled={busy}
                onChange={event => setAction(event.target.value)}
              >
                {data.actions.map(item => (
                  <option value={item.key} key={item.key}>
                    {item.labels?.[language] ?? item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {pl
              ? "Zapisanie reguły dla opublikowanej treści rozpoczyna odliczanie od nowa. Ręczny harmonogram ma pierwszeństwo przed wycofaniem publikacji."
              : "Saving a rule on a published record starts a new timer. A manual schedule takes priority over automatic expiry."}
          </p>
          {!valid ? (
            <p role="alert">
              {pl
                ? "Wybierz działanie i podaj od 1 do 3650 dni."
                : "Choose an action and enter 1 to 3,650 days."}
            </p>
          ) : null}
          {data.rule?.dueAt ? (
            <p className="border-t pt-4 text-sm" role="status">
              {pl ? "Następne uruchomienie" : "Next run"} ·{" "}
              {time.format(new Date(data.rule.dueAt))}
            </p>
          ) : null}
          {data.rule?.lastRunAt ? (
            <p className="text-sm">
              {pl ? "Ostatnia próba" : "Last evaluation"} ·{" "}
              {time.format(new Date(data.rule.lastRunAt))}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !valid || same}
              className="bg-primary text-primary-foreground min-h-11 rounded-xl px-4 text-sm font-medium disabled:opacity-50"
              onClick={() => onSave({ action, trigger, days: number })}
            >
              ✓ {pl ? "Zapisz regułę" : "Save rule"}
            </button>
            <button
              type="button"
              disabled={busy}
              className="hover:bg-muted min-h-11 rounded-xl border px-4 text-sm font-medium"
              onClick={() => (data.rule ? onSave(null) : setExpanded(false))}
            >
              {data.rule
                ? pl
                  ? "× Wyłącz regułę"
                  : "× Disable rule"
                : pl
                  ? "Anuluj"
                  : "Cancel"}
            </button>
          </div>
        </>
      )}
    </section>
  );
};
