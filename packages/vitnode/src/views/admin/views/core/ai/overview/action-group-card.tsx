import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { AiActionIcon } from "@/components/ai/action-icon";
import { RevealPanel } from "@/components/reveal-panel";
import { Badge } from "@/components/ui/badge";

import type { ActionEntry } from "./action-group-entries";

import { ActionGroupStats } from "./action-group-stats";

// Each branch owns the line from its parent to the fixed-height anchor beside its label.
const Branch = ({
  children,
  lit,
  right = false,
  last,
  penultimate,
  paired = false,
}: {
  children: React.ReactNode;
  lit: boolean;
  right?: boolean;
  last: boolean;
  penultimate: boolean;
  paired?: boolean;
}) => (
  <div
    className={cn(
      "relative min-w-0 ps-7 pt-3",
      paired && (right ? "@5xl/ai:ps-0 @5xl/ai:pe-4" : "@5xl/ai:ps-4"),
    )}
  >
    <span
      aria-hidden
      className={cn(
        "absolute start-3.5 top-0 h-10 w-3.5 rounded-es-lg border-s border-b transition-colors duration-200",
        lit ? "border-primary" : "border-muted-foreground/50",
        paired &&
          (right
            ? "@5xl/ai:start-auto @5xl/ai:end-0 @5xl/ai:w-4 @5xl/ai:rounded-ee-lg @5xl/ai:rounded-es-none @5xl/ai:border-s-0 @5xl/ai:border-e"
            : "@5xl/ai:start-0 @5xl/ai:w-4"),
      )}
    />
    {!last ? (
      <span
        aria-hidden
        className={cn(
          "border-muted-foreground/50 absolute start-3.5 top-8 bottom-0 border-s",
          paired &&
            (right && !penultimate
              ? "@5xl/ai:start-auto @5xl/ai:end-0"
              : "@5xl/ai:hidden"),
        )}
      />
    ) : null}
    {children}
    <span
      aria-hidden
      className={cn(
        "ring-card pointer-events-none absolute start-7 top-10 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 rtl:translate-x-1/2",
        lit ? "bg-primary" : "bg-muted-foreground",
        paired &&
          (right
            ? "@5xl/ai:start-auto @5xl/ai:end-4 @5xl/ai:translate-x-1/2 rtl:@5xl/ai:-translate-x-1/2"
            : "@5xl/ai:start-4"),
      )}
    />
  </div>
);

const RunsBadge = ({ entry }: { entry: ActionEntry }) => {
  const t = useTranslations("admin.ai.overview.groups");
  const failed = entry.totals?.failures ?? 0;
  if (failed) {
    return (
      <Badge variant="warning">
        <WarningCircleIcon aria-hidden weight="duotone" />
        {t("failed", { count: failed })}
      </Badge>
    );
  }

  const enabled = !!entry.action?.settings.enabled;
  return (
    <Badge
      variant={enabled && entry.totals?.operations ? "success" : "secondary"}
    >
      {t(!entry.action ? "history" : enabled ? "enabled" : "off")}
    </Badge>
  );
};

export interface ActionGroupCardActions {
  /** `null` when the pointer or keyboard focus leaves. */
  onHover: (id: string | null) => void;
  /** Pins or unpins an action. `button` is where focus returns to. */
  onToggle: (id: string, button: HTMLButtonElement) => void;
}

/** One action on its branch. On narrow screens its stats open below it. */
export const ActionGroupCard = ({
  active,
  entry,
  index,
  count,
  onHover,
  onToggle,
  paired,
  panelId,
  selected,
}: ActionGroupCardActions & {
  /** The hovered or pinned action, which dims the others. */
  active?: ActionEntry;
  entry: ActionEntry;
  index: number;
  /** How many cards the group has. */
  count: number;
  paired: boolean;
  panelId: string;
  selected: boolean;
}) => {
  const t = useTranslations("admin.ai.overview.groups");
  const highlighted = active === entry;

  return (
    <Branch
      last={index === count - 1}
      penultimate={index === count - 2}
      paired={paired}
      right={index % 2 === 0}
      lit={highlighted}
    >
      <button
        type="button"
        aria-pressed={selected}
        onPointerEnter={e => {
          if (e.pointerType === "mouse") onHover(entry.id);
        }}
        onPointerLeave={() => onHover(null)}
        onFocus={e => {
          if (e.currentTarget.matches(":focus-visible")) onHover(entry.id);
        }}
        onBlur={() => onHover(null)}
        onClick={e => onToggle(entry.id, e.currentTarget)}
        className={cn(
          "bg-card text-card-foreground focus-visible:outline-ring flex w-full min-w-0 cursor-pointer flex-col rounded-xl text-start text-sm ring-1 transition-[opacity,box-shadow,scale] duration-200 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 motion-safe:active:scale-98 motion-reduce:transition-none",
          highlighted ? "ring-primary/80" : "ring-border",
          active &&
            !highlighted &&
            "opacity-50 hover:opacity-80 focus-visible:opacity-100",
        )}
      >
        <span className="bg-popover text-popover-foreground flex w-full flex-1 items-center gap-2 rounded-xl p-2.5">
          <AiActionIcon
            icon={entry.action?.icon ?? null}
            enabled={!!entry.action?.settings.enabled}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm leading-tight font-medium text-pretty wrap-anywhere">
              {entry.name}
            </span>
            <span
              className="text-muted-foreground truncate text-xs"
              title={entry.model}
            >
              {entry.model}
            </span>
          </span>
        </span>
        <span className="text-muted-foreground flex w-full flex-wrap items-center justify-between gap-1 px-2.5 py-1.5 text-xs tabular-nums">
          {t("runs", { count: entry.totals?.operations ?? 0 })}
          <RunsBadge entry={entry} />
        </span>
      </button>
      <RevealPanel id={panelId} open={selected} className="@3xl/ai:hidden">
        <div className="p-3">
          <ActionGroupStats totals={entry.totals} />
        </div>
      </RevealPanel>
    </Branch>
  );
};
