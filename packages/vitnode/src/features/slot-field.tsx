import type { FeatureView } from "@vitnode/api/features/client";
import type { ColumnSpec } from "@vitnode/api/features/columns";

import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { addDays, todayIn } from "@vitnode/api/features/schema";
import { lengthFrom } from "@vitnode/api/features/slots";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormFieldFrame } from "@/components/form/common/field-frame";
import { Calendar } from "@/components/ui/calendar";
import { parseDateString, toDateString } from "@/components/ui/calendar-utils";
import { FormControl, useFormApi } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { useFeatureView } from "./context";
import { freeTimesOptions } from "./data";

/** What has to be chosen before there are times: the service, the stylist. */
const chosenFirst = ({ slot }: ColumnSpec): string[] =>
  [lengthFrom(slot?.lasts ?? 0)?.ref, slot?.per].filter(
    key => key !== undefined,
  );

const labelOf = ({ tables }: FeatureView, table: string, key: string) =>
  tables[table].columns[key].label;

/** "You can cancel until 2 days before", for a `slot()` that says so. */
const CancelBefore = ({ before }: { before: string }) => {
  const t = useTranslations("core.features.slot");
  const [amount, unit] = before.split(" ");

  return t(unit.startsWith("day") ? "cancel_days" : "cancel_hours", {
    amount: Number(amount),
  });
};

/**
 * A day, then one of its free times, for a `slot()` column. The server says
 * which are free, and checks again when the form is sent.
 */
export const SlotField = ({
  column,
  fixed,
  rowId,
  table,
  ...props
}: ItemAutoFormComponentProps & {
  column: ColumnSpec & { label: string };
  /** What the form does not ask for, such as the service it was opened from. */
  fixed: Readonly<Record<string, unknown>>;
  /** The row being edited, whose own time it may keep. */
  rowId?: number;
  table: string;
}) => {
  const t = useTranslations("core.features.slot");
  const format = useFormatter();
  const view = useFeatureView();
  const { timeZone } = view;
  const { form } = useFormApi();
  const keys = chosenFirst(column);
  const chosen = useSelector(form.store, state =>
    keys
      .map(key => {
        const values = state.values as Record<string, unknown>;

        return Number(values[key] ?? fixed[key] ?? 0);
      })
      .join(","),
  ).split(",");
  const missing = keys.find((_, index) => !Number(chosen[index]));
  const { data: days, isPending } = useQuery({
    ...freeTimesOptions(view.name, table, {
      ...Object.fromEntries(keys.map((key, index) => [key, chosen[index]])),
      ...(rowId === undefined ? {} : { except: String(rowId) }),
    }),
    enabled: missing === undefined,
  });
  const { name, onChange, value } = props.field as unknown as {
    name: string;
    onChange: (value: string | undefined) => void;
    value?: string;
  };
  const [picked, setPicked] = React.useState<string>();
  const open = Object.keys(days ?? {});
  const dayOfValue = value ? todayIn(timeZone, new Date(value)) : undefined;
  const day =
    [picked, dayOfValue].find(
      name => name !== undefined && open.includes(name),
    ) ?? open.at(0);
  const times = day === undefined ? [] : (days?.[day] ?? []);
  const isGone =
    days !== undefined &&
    value !== undefined &&
    !Object.values(days).some(all => all.includes(value));
  // Another service takes longer, or somebody was faster.
  React.useEffect(() => {
    if (!isGone) return;
    // Nobody left it empty, so it is not wrong yet.
    form.setFieldValue(name, undefined, { dontValidate: true });
  }, [form, isGone, name]);
  const first = parseDateString(todayIn(timeZone));
  const last = parseDateString(
    addDays(todayIn(timeZone), (column.maxDays ?? 1) - 1),
  );
  const cancelBefore = column.slot?.cancelBefore;

  return (
    <AutoFormFieldFrame
      description={
        column.hint ?? (cancelBefore && <CancelBefore before={cancelBefore} />)
      }
      isOptional={props.otherProps.isOptional}
      label={column.label}
    >
      <FormControl>
        {missing !== undefined ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
            {t("choose_first", {
              name: labelOf(view, table, missing).toLowerCase(),
            })}
          </p>
        ) : isPending ? (
          <Skeleton className="h-80 w-full rounded-lg" />
        ) : open.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
            {t("none")}
          </p>
        ) : (
          <div className="flex flex-col gap-4 rounded-lg border p-3">
            <Calendar
              className="mx-auto p-0"
              defaultMonth={parseDateString(day)}
              disabled={date => !open.includes(toDateString(date))}
              endMonth={last}
              mode="single"
              onSelect={date => {
                if (!date) return;
                setPicked(toDateString(date));
                onChange(undefined);
              }}
              required
              selected={parseDateString(day)}
              startMonth={first}
            />
            <div className="flex flex-col gap-2 border-t pt-3">
              <p aria-live="polite" className="text-sm font-medium">
                {day &&
                  format.dateTime(new Date(`${day}T12:00:00Z`), {
                    day: "numeric",
                    month: "long",
                    timeZone: "UTC",
                    weekday: "long",
                  })}
              </p>
              <ToggleGroup
                aria-label={column.label}
                className="grid w-full grid-cols-4 sm:grid-cols-5"
                onValueChange={([next]) => onChange(next ?? undefined)}
                spacing={2}
                value={value ? [value] : []}
                variant="outline"
              >
                {times.map(time => (
                  <ToggleGroupItem
                    className="w-full min-w-0 px-1 tabular-nums pointer-coarse:h-11"
                    key={time}
                    value={time}
                  >
                    {format.dateTime(new Date(time), {
                      timeStyle: "short",
                      timeZone,
                    })}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          </div>
        )}
      </FormControl>
    </AutoFormFieldFrame>
  );
};
