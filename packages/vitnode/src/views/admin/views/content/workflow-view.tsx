import type { ContentWorkflow } from "@vitnode/api/content";

export interface WorkflowSnapshot {
  state: string;
  version: number;
  assignee: string | null;
  actions: string[];
  history: {
    version: number;
    state: string;
    actor: string | null;
    action: string;
    at: string;
  }[];
}

/** Shared by the generated edit form and the interactive demo. */
export const WorkflowView = ({
  workflow,
  data,
  locale,
  busy,
  onAction,
}: {
  workflow: ContentWorkflow;
  data: WorkflowSnapshot;
  locale: string;
  busy: boolean;
  onAction: (action: string) => void;
}) => {
  const language = locale.split("-")[0] ?? "en";
  const pl = language === "pl";
  const title = (
    key: string,
    entry?: { labels?: Record<string, string>; label?: string },
  ) =>
    entry?.labels?.[locale] ??
    entry?.labels?.[language] ??
    entry?.label ??
    key.replaceAll("_", " ");
  const actionName = (action: string) => {
    if (action === "claim") return pl ? "Przypisz do mnie" : "Assign to me";
    if (action === "release") return pl ? "Usuń przypisanie" : "Unassign";
    return title(action, workflow.transitions[action]);
  };
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <section
      aria-busy={busy}
      className="bg-card text-card-foreground flex min-w-0 flex-col gap-5 rounded-2xl border p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">
          {pl ? "Etap pracy" : "Workflow"}
        </h3>
        <span
          className="bg-secondary text-secondary-foreground rounded-full px-3 py-1 text-sm font-medium"
          role="status"
        >
          {title(data.state, workflow.states[data.state])}
        </span>
      </div>
      {workflow.assignments ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">
            {pl ? "Osoba odpowiedzialna" : "Assigned to"}
          </span>
          <strong>{data.assignee ?? (pl ? "Nikt" : "Unassigned")}</strong>
        </div>
      ) : null}
      {data.actions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {data.actions.map((action, index) => (
            <button
              type="button"
              className={
                index === 0
                  ? "bg-primary text-primary-foreground min-h-11 rounded-xl px-4 text-sm font-medium disabled:opacity-50"
                  : "hover:bg-muted min-h-11 rounded-xl border px-4 text-sm font-medium disabled:opacity-50"
              }
              key={action}
              disabled={busy}
              onClick={() => onAction(action)}
            >
              <span aria-hidden className="me-2">
                →
              </span>
              {actionName(action)}
            </button>
          ))}
        </div>
      ) : null}
      {data.history.length > 0 ? (
        <div className="flex flex-col gap-3 border-t pt-4">
          <h4 className="text-sm font-semibold">
            {pl ? "Ostatnie zmiany" : "Recent changes"}
          </h4>
          <ol className="flex max-h-64 flex-col gap-3 overflow-y-auto text-sm">
            {data.history.map(row => (
              <li
                key={row.version}
                className="flex flex-wrap items-baseline justify-between gap-1"
              >
                <span className="wrap-anywhere">
                  {row.actor ?? (pl ? "Usunięte konto" : "Deleted account")} ·{" "}
                  {actionName(row.action)}
                </span>
                <time dateTime={row.at} className="text-muted-foreground">
                  {time.format(new Date(row.at))}
                </time>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
};
