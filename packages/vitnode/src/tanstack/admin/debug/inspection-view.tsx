import React from "react";

interface Entry {
  contentTypeId: string;
  pluginId: string;
  features: Record<string, boolean>;
  search: null | {
    healthy: boolean;
    canonicalIndexedTotal: number;
    expectedTotal: number;
    provider: { verified: boolean };
  };
  schedules: null | {
    pending: number;
    withErrors: number;
    failedEffects: number;
  };
}

interface Link {
  column: string;
  source: string;
  target: string;
  targetColumn: string;
}
interface Details {
  table: string;
  fields: { name: string; kind: string; exposed: boolean }[];
  links: Link[];
  checked: (Link & { scanned: number; missing: number })[];
}

export const InspectionView = ({
  rows,
  selected,
  onSelect,
  details,
  pl = false,
  busy = false,
}: {
  rows: Entry[];
  selected: string;
  onSelect: (key: string) => void;
  details?: Details;
  pl?: boolean;
  busy?: boolean;
}) => {
  const [filter, setFilter] = React.useState("");
  const label = pl ? "Filtruj typy treści" : "Filter content types";
  const current = rows.find(row => row.contentTypeId === selected);
  const search = current?.search;
  const schedules = current?.schedules;
  const matches = rows.filter(row =>
    row.contentTypeId.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4">
      <input
        aria-label={label}
        placeholder={label}
        className="bg-background w-full rounded-lg border px-3 py-2"
        value={filter}
        onChange={event => setFilter(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {matches.map(row => (
          <button
            type="button"
            className="aria-pressed:bg-primary aria-pressed:text-primary-foreground rounded-full border px-3 py-2 text-sm"
            aria-pressed={selected === row.contentTypeId}
            key={row.contentTypeId}
            onClick={() => onSelect(row.contentTypeId)}
          >
            {row.contentTypeId}
          </button>
        ))}
        {!matches.length && (pl ? "Brak wyników" : "No matching types")}
      </div>
      {current ? (
        <section
          className="bg-card space-y-4 rounded-xl border p-4"
          aria-busy={busy}
        >
          <header>
            <span className="text-muted-foreground text-sm">
              {current.pluginId}
            </span>
            <h3 className="text-xl font-semibold">{current.contentTypeId}</h3>
          </header>
          <div className="flex flex-wrap gap-2">
            {Object.entries(current.features)
              .filter(([, active]) => active)
              .map(([name]) => (
                <code
                  key={name}
                  className="bg-muted rounded-md px-2 py-1 text-xs"
                >
                  {name}
                </code>
              ))}
          </div>
          {search ? (
            <p>
              {pl ? "Indeks" : "Search index"} · {search.canonicalIndexedTotal}{" "}
              / {search.expectedTotal} ·{" "}
              <strong>
                {!search.provider.verified
                  ? pl
                    ? "Niezweryfikowany"
                    : "Unverified"
                  : search.healthy
                    ? pl
                      ? "OK"
                      : "Healthy"
                    : pl
                      ? "Sprawdź indeks"
                      : "Check index"}
              </strong>
            </p>
          ) : null}
          {schedules ? (
            <p>
              {pl ? "Zaplanowane" : "Pending"} · {schedules.pending} ·{" "}
              {pl ? "Błędy" : "Errors"} ·{" "}
              {schedules.withErrors + schedules.failedEffects}
            </p>
          ) : null}
          {busy ? (
            <p role="status">{pl ? "Sprawdzanie…" : "Inspecting…"}</p>
          ) : null}
          {details ? (
            <>
              <h4 className="font-mono font-semibold">{details.table}</h4>
              <ul className="divide-y border-y">
                {details.fields.map(field => (
                  <li
                    className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                    key={field.name}
                  >
                    <code>{field.name}</code>
                    <span>
                      {field.kind} {field.exposed ? "· API" : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <h4 className="font-semibold">
                {pl ? "Sprawdzone powiązania" : "Sampled references"} ·{" "}
                {details.checked.length} / {details.links.length}
              </h4>
              <ul className="space-y-3">
                {details.checked.map(link => (
                  <li
                    className="text-sm break-words"
                    key={link.source + "." + link.column}
                  >
                    <code>
                      {link.source}.{link.column} → {link.target}.
                      {link.targetColumn}
                    </code>
                    <p
                      className={
                        link.missing
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }
                    >
                      {link.scanned} {pl ? "sprawdzono" : "checked"} ·{" "}
                      {link.missing} {pl ? "brakuje" : "missing"}
                    </p>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="rounded-lg border px-3 py-2 text-sm"
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob(
                      [
                        JSON.stringify(
                          { summary: current, schema: details },
                          null,
                          2,
                        ),
                      ],
                      { type: "application/json" },
                    ),
                  );
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = current.contentTypeId + ".json";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                {pl ? "Pobierz raport JSON" : "Download JSON report"}
              </button>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
};
