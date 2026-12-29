import { cn } from "cn";

import type { ActionEntry } from "./action-group-entries";

import {
  ActionGroupCard,
  type ActionGroupCardActions,
} from "./action-group-card";
import { ActionGroupHub } from "./action-group-hub";

const lineColor = (lit: boolean) =>
  lit ? "border-primary" : "border-muted-foreground/50";

/** Stacked groups: one line down the side with a turn into each hub. */
const StackedLines = ({
  last,
  lit,
  wide,
}: {
  last: boolean;
  lit: boolean;
  wide: boolean;
}) => (
  <>
    <div
      aria-hidden
      className={cn(
        "absolute start-3.5 top-0 h-11 w-3.5 rounded-es-lg border-s border-b",
        lineColor(lit),
        wide && "@3xl/ai:hidden",
      )}
    />
    {!last ? (
      <div
        aria-hidden
        className={cn(
          "border-muted-foreground/50 absolute start-3.5 top-9 bottom-0 border-s",
          wide && "@3xl/ai:hidden",
        )}
      />
    ) : null}
  </>
);

/** Groups side by side: lines from the root hub down to each column. */
const ColumnLines = ({
  anyLit,
  center,
  groupCount,
  left,
  lit,
  split,
}: {
  /** Some group is lit, so the stretch every group shares is too. */
  anyLit: boolean;
  center: boolean;
  groupCount: number;
  left: boolean;
  lit: boolean;
  split: boolean;
}) => (
  <div aria-hidden className="hidden @3xl/ai:block">
    {center ? (
      <div
        className={cn(
          "absolute start-1/2 top-0 h-10 border-s",
          lineColor(anyLit),
        )}
      />
    ) : (
      <>
        <div
          className={cn(
            "absolute top-5 h-5 w-1/2 border-t",
            lineColor(lit),
            left
              ? "start-1/2 rounded-ss-lg border-s"
              : "end-1/2 rounded-se-lg border-e",
          )}
        />
        {groupCount === 2 ? (
          <div
            className={cn(
              "absolute top-0 h-5 border-s",
              lineColor(anyLit),
              left ? "end-0" : "start-0",
            )}
          />
        ) : (
          <div
            className={cn(
              "absolute top-5 w-1/2 border-t",
              lineColor(lit),
              left ? "start-full" : "end-full",
              split && "@5xl/ai:w-full",
            )}
          />
        )}
      </>
    )}
  </div>
);

/** One plugin's actions. Three groups put the largest, which is first, in the middle. */
export const ActionGroupSection = ({
  active,
  entries,
  groupCount,
  index,
  onHover,
  onToggle,
  panelIdPrefix,
  plugin,
  selected,
  split,
}: ActionGroupCardActions & {
  active?: ActionEntry;
  entries: ActionEntry[];
  groupCount: number;
  index: number;
  panelIdPrefix: string;
  plugin: string;
  selected?: ActionEntry;
  /** The largest group shows its cards in two columns. */
  split: boolean;
}) => {
  const lit = active?.plugin === plugin;
  const paired = split && index === 0;
  const wide = groupCount <= 3;
  const center = groupCount === 1 || (groupCount === 3 && index === 0);

  return (
    <section
      aria-label={plugin}
      className={cn(
        "relative min-w-0 ps-7 pt-4",
        wide && "@3xl/ai:px-3 @3xl/ai:pt-10",
        groupCount === 3 && center && "@3xl/ai:col-start-2 @3xl/ai:row-start-1",
      )}
    >
      <StackedLines last={index === groupCount - 1} lit={lit} wide={wide} />
      {wide ? (
        <ColumnLines
          anyLit={!!active}
          center={center}
          groupCount={groupCount}
          left={index === (groupCount === 3 ? 1 : 0)}
          lit={lit}
          split={split}
        />
      ) : null}
      <ActionGroupHub
        name={plugin}
        actions={entries.length}
        runs={entries.reduce(
          (sum, entry) => sum + (entry.totals?.operations ?? 0),
          0,
        )}
        dim={!!active && !lit}
        lit={lit}
      />
      <span
        aria-hidden
        className={cn(
          "ring-card absolute start-7 top-11 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 rtl:translate-x-1/2",
          lit ? "bg-primary" : "bg-muted-foreground",
          wide && "@3xl/ai:start-1/2 @3xl/ai:top-10",
        )}
      />
      <div className={cn("grid grid-cols-1", paired && "@5xl/ai:grid-cols-2")}>
        {entries.map((entry, i) => (
          <ActionGroupCard
            key={entry.id}
            active={active}
            count={entries.length}
            entry={entry}
            index={i}
            onHover={onHover}
            onToggle={onToggle}
            paired={paired}
            panelId={panelIdPrefix + entry.id}
            selected={selected === entry}
          />
        ))}
      </div>
    </section>
  );
};
