import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import {
  CalendarDotsIcon,
  ClockCountdownIcon,
  GlobeHemisphereWestIcon,
  PaperPlaneTiltIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { ScheduledTime } from "@vitnode/core/components/scheduled-time";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { FormMessage, useFormField } from "@vitnode/core/components/ui/form";
import { Input } from "@vitnode/core/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import {
  contentScheduleOffsetMinutes,
  resolveContentScheduleWallTime,
} from "@vitnode/core/content";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";

import { forumQueryKeys } from "./forum-queries";
import { ComposerFrame } from "./topic-composer-ui";
import {
  defaultTopicSchedule,
  isTopicScheduleValue,
  pad,
  resolveTopicSchedule,
  TOPIC_SCHEDULE_NOW,
  type TopicScheduleResolution,
  type TopicScheduleValue,
  wallInputsAt,
  wallOf,
} from "./topic-schedule-value";

/** Whether the member may schedule, their starting zone and the limits. */
export const topicScheduleEligibilityQueryOptions = (userId: number) =>
  queryOptions({
    queryFn: async () => {
      const res = await fetcher({
        plugin: "@vitnode/core",
        method: "get",
        module: "content",
        path: "/member-schedules/eligibility",
        args: { query: { contentTypeId: topicRef.id } },
      });
      if (res.status !== 200) {
        throw new Error("Loading scheduling options failed.");
      }
      const data = await res.json();

      return {
        ...data,
        // The server clock decides; the composer checks against it.
        skewMs: new Date(data.now).getTime() - Date.now(),
      };
    },
    queryKey: forumQueryKeys.scheduleEligibility(userId),
    staleTime: 30_000,
  });

export type TopicScheduleEligibility = Awaited<
  ReturnType<
    NonNullable<
      ReturnType<typeof topicScheduleEligibilityQueryOptions>["queryFn"]
    >
  >
>;

/** Read in the browser only: who may schedule is private to the viewer. */
export const useTopicScheduleEligibility = () => {
  const userId = useSessionQuery().data?.user?.id;

  return useQuery({
    ...topicScheduleEligibilityQueryOptions(userId ?? 0),
    enabled: userId !== undefined,
  });
};

const browserTimeZone = (): null | string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

const zoneList = (preferred: readonly (null | string)[]): string[] => {
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf("timeZone");
  } catch {
    all = [];
  }
  const first = preferred.filter((zone): zone is string => !!zone);

  return [...new Set([...first, ...all, "UTC"])];
};

const offsetLabel = (instant: Date, timeZone: string) => {
  const minutes = contentScheduleOffsetMinutes(instant.getTime(), timeZone);
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);

  return `UTC${sign}${Math.trunc(abs / 60)}${abs % 60 ? `:${pad(abs % 60)}` : ""}`;
};

/** What the composer's choice means, in words, before anything is sent. */
const ScheduleSummary = ({
  eligibility,
  onChange,
  value,
}: {
  eligibility: TopicScheduleEligibility;
  onChange: (value: TopicScheduleValue) => void;
  value: TopicScheduleValue;
}) => {
  const t = useTranslations("@vitnode/forum.topics.schedule");
  const format = useFormatter();
  const resolution = resolveTopicSchedule(value, eligibility);
  const at = (instant: Date) =>
    format.dateTime(instant, {
      hour: "numeric",
      minute: "2-digit",
      timeZone: value.timeZone,
    });

  const wall = wallOf(value);
  if (!wall || !value.timeZone || resolution.kind === "now") return null;

  if (resolution.kind === "gap") {
    return (
      <Alert
        icon={<WarningCircleIcon aria-hidden weight="duotone" />}
        role="alert"
        variant="warning"
      >
        <AlertTitle>{t("gap.title", { time: value.time })}</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-2">
          <span className="text-pretty">
            {t("gap.desc", { zone: value.timeZone })}
          </span>
          <Button
            onClick={() => {
              onChange({
                ...value,
                ...wallInputsAt(resolution.next, value.timeZone),
              });
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            <ClockCountdownIcon aria-hidden weight="duotone" />
            {t("gap.use", { time: at(resolution.next) })}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const ready =
    resolution.kind === "ready" ||
    resolution.kind === "too_soon" ||
    resolution.kind === "too_late" ? (
      <ReadyLine eligibility={eligibility} resolution={resolution} />
    ) : null;
  const zoned = resolveContentScheduleWallTime(wall, value.timeZone);
  if (zoned.kind !== "ambiguous") return ready;

  // The hour clocks repeat: which of the two is the author's to say.
  return (
    <fieldset className="bg-muted ring-border flex min-w-0 flex-col gap-3 rounded-xl p-3 ring-1">
      <legend className="text-foreground px-1 text-sm font-medium">
        {t("ambiguous.title", { time: value.time })}
      </legend>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {t("ambiguous.desc", { zone: value.timeZone })}
      </p>
      <RadioGroup
        onValueChange={next => {
          onChange({
            ...value,
            pick: next === "earlier" ? "earlier" : "later",
          });
        }}
        value={value.pick ?? ""}
      >
        {(["earlier", "later"] as const).map(option => (
          <label
            className="flex items-center gap-3 text-sm leading-relaxed"
            key={option}
          >
            <RadioGroupItem value={option} />
            {t(`ambiguous.${option}`, {
              offset: offsetLabel(zoned[option], value.timeZone),
            })}
          </label>
        ))}
      </RadioGroup>
      {ready}
    </fieldset>
  );
};

const ReadyLine = ({
  eligibility,
  resolution,
}: {
  eligibility: TopicScheduleEligibility;
  resolution: Extract<
    TopicScheduleResolution,
    { kind: "ready" | "too_late" | "too_soon" }
  >;
}) => {
  const t = useTranslations("@vitnode/forum.topics.schedule");
  if (resolution.kind !== "ready") {
    return (
      <p
        className="text-destructive text-sm leading-relaxed text-pretty"
        role="alert"
      >
        {resolution.kind === "too_soon"
          ? t("too_soon", { minutes: eligibility.limits.minLeadMinutes })
          : t("too_late", { days: eligibility.limits.maxLeadDays })}
      </p>
    );
  }

  return (
    <div className="bg-muted/60 flex flex-col gap-1.5 rounded-lg p-3 text-sm leading-relaxed">
      <span className="text-muted-foreground">{t("summary.label")}</span>
      <ScheduledTime
        className="text-foreground font-medium text-pretty"
        date={resolution.instant}
        timeZone={resolution.request.timeZone}
        viewerTime={time => t("summary.your_time", { time })}
      />
      <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
        {t("summary.note")}
      </span>
    </div>
  );
};

/**
 * The composer's "When it goes live" choice: Post now, or Schedule with a
 * date, time and zone. Shown only to members whose roles allow scheduling;
 * when the site's scheduler is not running, Schedule is disabled and says so
 * rather than silently posting now.
 */
export const TopicScheduleField = ({
  bare = false,
  eligibility,
  field,
}: ItemAutoFormComponentProps & {
  /** Only the date, time and zone - no frame and no Post now - for a reschedule. */
  bare?: boolean;
  eligibility: TopicScheduleEligibility;
}) => {
  const t = useTranslations("@vitnode/forum.topics.schedule");
  const { formItemId } = useFormField();
  const value = isTopicScheduleValue(field.value)
    ? field.value
    : TOPIC_SCHEDULE_NOW;
  const onChange = (next: TopicScheduleValue) => {
    field.onChange(next);
  };
  const browserZone = React.useSyncExternalStore(
    () => () => {},
    browserTimeZone,
    () => null,
  );
  const zones = React.useMemo(
    () => zoneList([value.timeZone, eligibility.timeZone, browserZone]),
    [value.timeZone, eligibility.timeZone, browserZone],
  );
  const runnerDown = eligibility.reason === "runner";

  const picker = (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t("date")}
          <Input
            id={formItemId}
            onChange={event => {
              onChange({ ...value, date: event.target.value, pick: null });
            }}
            required
            type="date"
            value={value.date}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t("time")}
          <Input
            onChange={event => {
              onChange({ ...value, pick: null, time: event.target.value });
            }}
            required
            step={60}
            type="time"
            value={value.time}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        <span className="flex items-center gap-1.5">
          <GlobeHemisphereWestIcon
            aria-hidden
            className="text-muted-foreground size-4"
            weight="duotone"
          />
          {t("zone")}
        </span>
        <NativeSelect
          className="w-full"
          onChange={event => {
            onChange({ ...value, pick: null, timeZone: event.target.value });
          }}
          value={value.timeZone}
        >
          {zones.map(zone => (
            <NativeSelectOption key={zone} value={zone}>
              {zone.replaceAll("_", " ")}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {browserZone && browserZone !== value.timeZone ? (
          <span className="text-muted-foreground text-xs leading-relaxed font-normal text-pretty">
            {t("zone_differs", { zone: browserZone })}
          </span>
        ) : null}
      </label>
      <ScheduleSummary
        eligibility={eligibility}
        onChange={onChange}
        value={value}
      />
    </div>
  );

  if (bare) {
    return (
      <div className="flex flex-col gap-2">
        {picker}
        <FormMessage />
      </div>
    );
  }

  return (
    <ComposerFrame
      icon={CalendarDotsIcon}
      panelClassName="gap-4"
      title={t("title")}
    >
      <ToggleGroup
        aria-label={t("title")}
        className="w-full"
        onValueChange={next => {
          const mode = next[0];
          if (mode === "now") onChange(TOPIC_SCHEDULE_NOW);
          if (mode === "later" && value.mode !== "later") {
            onChange(defaultTopicSchedule(eligibility.timeZone));
          }
        }}
        value={[value.mode]}
      >
        <ToggleGroupItem className="flex-1" value="now">
          <PaperPlaneTiltIcon aria-hidden weight="duotone" />
          {t("now")}
        </ToggleGroupItem>
        <ToggleGroupItem className="flex-1" disabled={runnerDown} value="later">
          <CalendarDotsIcon aria-hidden weight="duotone" />
          {t("later")}
        </ToggleGroupItem>
      </ToggleGroup>

      {runnerDown ? (
        <Alert
          icon={<WarningCircleIcon aria-hidden weight="duotone" />}
          variant="warning"
        >
          <AlertTitle>{t("runner.title")}</AlertTitle>
          <AlertDescription className="text-pretty">
            {t("runner.desc")}
          </AlertDescription>
        </Alert>
      ) : null}

      {value.mode === "later" ? (
        picker
      ) : (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("now_desc")}
        </p>
      )}
      <FormMessage />
    </ComposerFrame>
  );
};

export {
  isTopicScheduleValue,
  resolveTopicSchedule,
  TOPIC_SCHEDULE_NOW,
  topicScheduleFromState,
  type TopicScheduleValue,
  zodTopicScheduleValue,
} from "./topic-schedule-value";
