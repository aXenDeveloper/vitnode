import type { ReactNode } from "react";

import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

interface MergeRecord {
  label: string;
  name: ReactNode;
  notes?: ReactNode;
}

export interface MergeRecordsProps {
  fields: readonly {
    id: string;
    label: ReactNode;
    source: ReactNode;
    target: ReactNode;
    different?: boolean;
  }[];
  source: MergeRecord;
  target: MergeRecord;
}

/** Read-only comparison. The caller supplies localized labels and marks differences before formatting values. */
export const MergeRecords = ({ fields, source, target }: MergeRecordsProps) => {
  const panel = (side: "source" | "target", record: MergeRecord) => (
    <section
      aria-label={record.label}
      className="flex min-w-0 flex-col overflow-hidden rounded-lg border"
      data-slot={`merge-records-${side}`}
    >
      <div
        className={cn(
          "flex flex-col gap-1 border-b p-3",
          side === "target"
            ? "bg-accent text-accent-foreground"
            : "bg-muted/50 text-foreground",
        )}
      >
        <h3 className="text-sm">{record.label}</h3>
        <div className="font-medium">{record.name}</div>
      </div>
      <dl className="divide-y">
        {fields.map(field => (
          <div
            className="flex items-baseline justify-between gap-3 px-3 py-2"
            key={field.id}
          >
            <dt className="text-muted-foreground min-w-0">{field.label}</dt>
            <dd
              className={cn(
                "min-w-0 text-end tabular-nums",
                field.different && "font-semibold",
              )}
            >
              {field[side]}
            </dd>
          </div>
        ))}
      </dl>
      {record.notes}
    </section>
  );

  return (
    <div className="@container w-full" data-slot="merge-records">
      <div className="grid gap-2 text-sm leading-relaxed wrap-anywhere @lg:grid-cols-[1fr_auto_1fr]">
        {panel("source", source)}
        <ArrowRightIcon
          aria-hidden="true"
          className="text-muted-foreground size-5 rotate-90 place-self-center @lg:rotate-0 @lg:rtl:rotate-180"
        />
        {panel("target", target)}
      </div>
    </div>
  );
};
