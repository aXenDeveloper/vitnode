import React from "react";
import { useLocale, useTranslations } from "use-intl";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxMatch,
} from "./combobox";
import { supportedTimeZones, timeZoneLabel } from "./time-zone-picker-utils";

export interface TimeZonePickerProps extends Pick<
  React.ComponentProps<"input">,
  | "aria-describedby"
  | "aria-invalid"
  | "aria-label"
  | "aria-labelledby"
  | "aria-required"
  | "className"
  | "disabled"
  | "id"
  | "name"
  | "onBlur"
  | "placeholder"
  | "ref"
> {
  /** Preview local times at this instant. Defaults to the moment the list opens. */
  at?: Date;
  /** Supply a translated label to offer "auto" before the IANA zones. */
  autoLabel?: string;
  onChange: (zone: string) => void;
  value: string;
  /** Restrict choices to these IANA identifiers. */
  zones?: readonly string[];
}

const previewAt = (zone: string, instant: Date, locale: string) => {
  try {
    const clock = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: zone,
    }).format(instant);
    const offset = new Intl.DateTimeFormat("en", {
      timeZone: zone,
      timeZoneName: "longOffset",
    })
      .formatToParts(instant)
      .find(part => part.type === "timeZoneName")
      ?.value.replace("GMT", "UTC");

    return { clock, offset };
  } catch {
    // A profile may contain a newer IANA identifier than this browser knows.
    return null;
  }
};

/** Search by city, region, IANA identifier or UTC offset. */
export const TimeZonePicker = ({
  at,
  autoLabel,
  disabled,
  name,
  onChange,
  placeholder,
  value,
  zones,
  ...input
}: TimeZonePickerProps) => {
  const t = useTranslations("core.global");
  const locale = useLocale();
  const [openedAt, setOpenedAt] = React.useState<Date>();
  const instant = at ?? openedAt;
  const items = React.useMemo(() => {
    const choices = (zones ?? supportedTimeZones()).filter(
      zone => zone !== "auto",
    );

    return autoLabel ? ["auto", ...choices] : choices;
  }, [autoLabel, zones]);
  const previews = React.useMemo(() => {
    const result = new Map<string, ReturnType<typeof previewAt>>();
    if (instant) {
      for (const zone of items) {
        if (zone !== "auto") result.set(zone, previewAt(zone, instant, locale));
      }
    }

    return result;
  }, [instant, items, locale]);
  const label = (zone: string) =>
    zone === "auto" && autoLabel ? autoLabel : timeZoneLabel(zone);

  return (
    <Combobox<string>
      autoHighlight
      disabled={disabled}
      filter={(zone, query) => {
        const search = query.trim().replaceAll("_", " ").toLowerCase();

        return (
          label(zone).toLowerCase().includes(search) ||
          !!previews.get(zone)?.offset?.toLowerCase().includes(search)
        );
      }}
      items={items}
      itemToStringLabel={label}
      name={name}
      onOpenChange={open => {
        if (open) setOpenedAt(new Date());
      }}
      onValueChange={zone => {
        if (zone !== null) onChange(zone);
      }}
      value={value}
    >
      <ComboboxInput
        {...input}
        disabled={disabled}
        placeholder={placeholder ?? t("select_option")}
      />
      <ComboboxContent className="min-w-[min(20rem,var(--available-width))]">
        <ComboboxEmpty>{t("results_not_found")}</ComboboxEmpty>
        <ComboboxList>
          {(zone: string) => {
            const preview = previews.get(zone);
            const title = label(zone);
            const split = zone === "auto" ? -1 : title.lastIndexOf("/");

            return (
              <ComboboxItem key={zone} value={zone}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium wrap-anywhere">
                    <ComboboxMatch>{title.slice(split + 1)}</ComboboxMatch>
                  </span>
                  {split >= 0 && (
                    <span className="text-muted-foreground text-xs wrap-anywhere">
                      <ComboboxMatch>{title.slice(0, split)}</ComboboxMatch>
                    </span>
                  )}
                </span>
                {preview && (
                  <span className="flex shrink-0 flex-col items-end tabular-nums">
                    <span>{preview.clock}</span>
                    <bdi className="text-muted-foreground text-xs" dir="ltr">
                      {preview.offset}
                    </bdi>
                  </span>
                )}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
};
