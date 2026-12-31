import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  CalendarPlusIcon,
  CalendarXIcon,
  ChartBarHorizontalIcon,
  CheckIcon,
  IdentificationBadgeIcon,
  PencilSimpleIcon,
  ShuffleIcon,
  TextAlignLeftIcon,
  TextTIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import React from "react";
import { useTranslations } from "use-intl";

import { FORUM_POLL_LIMITS, FORUM_POLL_RESULTS } from "@/polls/contract";

import type { PollDraft, PollDraftErrors } from "./poll-draft";

import { FoldReveal } from "../fold-reveal";
import { toLocalDateTime } from "./poll-draft";
import { FieldProblem } from "./poll-field-problem";
import { PollPick } from "./poll-pick";
import { usePollDate } from "./use-poll-date";

const ShuffleLineIcon = lineIcon(ShuffleIcon);
const TextTLineIcon = lineIcon(TextTIcon);
const TextAlignLeftLineIcon = lineIcon(TextAlignLeftIcon);

const DAY = 86_400_000;
const PRESET_DAYS = [1, 3, 7] as const;
const inDays = (days: number) =>
  toLocalDateTime(new Date(Date.now() + days * DAY).toISOString());

const RowLabel = ({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon: PhosphorIcon;
}) => (
  <span className="flex min-w-0 items-center gap-3 leading-snug">
    <Icon
      aria-hidden
      className="text-muted-foreground size-5 shrink-0"
      weight="duotone"
    />
    {children}
  </span>
);

const Rows = ({ children }: { children: React.ReactNode }) => (
  <div className="divide-border divide-y rounded-lg border px-3 text-sm">
    {children}
  </div>
);

const SwitchRow = ({
  checked,
  icon,
  label,
  onChange,
}: {
  checked: boolean;
  icon: PhosphorIcon;
  label: string;
  onChange: (next: boolean) => void;
}) => (
  <Label className="flex min-h-12 cursor-pointer justify-between gap-4 font-normal">
    <RowLabel icon={icon}>{label}</RowLabel>
    <Switch checked={checked} onCheckedChange={onChange} />
  </Label>
);

/** When voting opens or closes: common answers first, an exact date on request. */
const WhenRow = ({
  error,
  icon,
  kind,
  onChange,
  value,
}: {
  error?: string;
  icon: PhosphorIcon;
  kind: "closes" | "opens";
  /** `null` turns the date off; `""` is a date still being typed. */
  onChange: (next: null | string) => void;
  value: null | string;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.settings");
  const id = React.useId();
  const format = usePollDate();
  const [exact, setExact] = React.useState(false);
  const date = value ? format(value) : null;

  return (
    <div>
      <div className="flex min-h-12 items-center justify-between gap-4">
        <RowLabel icon={icon}>{t(`${kind}.label`)}</RowLabel>
        <PollPick
          invalid={!!error}
          items={[
            { label: t(`${kind}.none`), value: "none" },
            ...(date ? [{ label: date, value: "set" }] : []),
            ...PRESET_DAYS.map(days => ({
              label: t("in_days", { count: days }),
              value: String(days),
            })),
            { label: t("exact"), value: "exact" },
          ]}
          label={t(`${kind}.label`)}
          onChange={next => {
            if (next === "set") return;
            setExact(next === "exact");
            if (next === "none") onChange(null);
            else if (next === "exact") onChange(date ? value : inDays(7));
            else onChange(inDays(Number(next)));
          }}
          value={date ? "set" : value === null ? "none" : "exact"}
        />
      </div>
      <FoldReveal
        className="flex min-w-0 flex-col gap-2 p-1 pb-3"
        open={value !== null && (exact || !!error)}
      >
        <Label htmlFor={`${id}-date`}>{t(`${kind}.at`)}</Label>
        <Input
          aria-describedby={`${id}-zone ${id}-error`}
          aria-invalid={!!error}
          className="h-11 max-w-full"
          id={`${id}-date`}
          onChange={event => {
            onChange(event.target.value);
          }}
          type="datetime-local"
          value={value ?? ""}
        />
        <p
          className="text-muted-foreground text-sm leading-relaxed"
          id={`${id}-zone`}
        >
          {t("zone", {
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          })}
        </p>
        <FieldProblem id={`${id}-error`} message={error} />
      </FoldReveal>
    </div>
  );
};

const SettingsFields = ({
  allowResultsBeforeVote,
  errors,
  onChange,
  value,
}: {
  allowResultsBeforeVote: boolean;
  errors: PollDraftErrors;
  onChange: (patch: Partial<PollDraft>) => void;
  value: PollDraft;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.settings");
  const id = React.useId();
  // Emptied while typing a start: still "on a date", just not a whole one yet.
  const [typingStart, setTypingStart] = React.useState(false);
  const start = !value.opensAt && !typingStart ? null : (value.opensAt ?? "");

  return (
    <div className="flex flex-col gap-4">
      <Rows>
        <WhenRow
          error={errors.closesAt}
          icon={CalendarXIcon}
          kind="closes"
          onChange={next => {
            onChange({ closesAt: next ?? "", hasDeadline: next !== null });
          }}
          value={value.hasDeadline ? value.closesAt : null}
        />
        <div>
          <div className="flex min-h-12 items-center justify-between gap-4">
            <RowLabel icon={ChartBarHorizontalIcon}>
              {t("results.label")}
            </RowLabel>
            <PollPick
              invalid={!!errors.results}
              items={FORUM_POLL_RESULTS.filter(
                result => allowResultsBeforeVote || result !== "always",
              ).map(result => ({
                label: t(`results.${result}`),
                value: result,
              }))}
              label={t("results.label")}
              onChange={results => {
                onChange({ results });
              }}
              value={value.results}
            />
          </div>
          <FieldProblem id={`${id}-results-error`} message={errors.results} />
        </div>
        <WhenRow
          error={errors.opensAt}
          icon={CalendarPlusIcon}
          kind="opens"
          onChange={next => {
            setTypingStart(next === "");
            onChange({ opensAt: next ?? "" });
          }}
          value={start}
        />
      </Rows>
      <Rows>
        <SwitchRow
          checked={value.allowVoteChange}
          icon={PencilSimpleIcon}
          label={t("change")}
          onChange={allowVoteChange => {
            onChange({ allowVoteChange });
          }}
        />
        {/* A ranking is always anonymous. */}
        {value.ranked ? null : (
          <SwitchRow
            checked={!!value.publicVotes}
            icon={IdentificationBadgeIcon}
            label={t("public_votes")}
            onChange={publicVotes => {
              onChange({ publicVotes });
            }}
          />
        )}
        <SwitchRow
          checked={!!value.shuffle}
          icon={ShuffleLineIcon}
          label={t("shuffle")}
          onChange={shuffle => {
            onChange({ shuffle });
          }}
        />
      </Rows>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-title`}>
          <TextTLineIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          {t("heading")}
          <span className="text-muted-foreground font-normal">
            {t("optional_hint")}
          </span>
        </Label>
        <Input
          aria-invalid={!!errors.title}
          id={`${id}-title`}
          maxLength={FORUM_POLL_LIMITS.titleMax}
          onChange={event => {
            onChange({ title: event.target.value });
          }}
          value={value.title ?? ""}
        />
        <FieldProblem id={`${id}-title-error`} message={errors.title} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-description`}>
          <TextAlignLeftLineIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          {t("description")}
          <span className="text-muted-foreground font-normal">
            {t("optional_hint")}
          </span>
        </Label>
        <Textarea
          aria-invalid={!!errors.description}
          id={`${id}-description`}
          maxLength={FORUM_POLL_LIMITS.descriptionMax}
          onChange={event => {
            onChange({ description: event.target.value });
          }}
          rows={2}
          value={value.description ?? ""}
        />
        <FieldProblem
          id={`${id}-description-error`}
          message={errors.description}
        />
      </div>
    </div>
  );
};

/** The poll-wide settings: a dialog, or a bottom drawer on phones. */
export const PollSettings = ({
  onOpenChange,
  open,
  ...fields
}: React.ComponentProps<typeof SettingsFields> & {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls.editor.settings");
  const isMobile = useIsMobile();
  const done = (
    <Button
      className="pointer-coarse:h-11"
      onClick={() => {
        onOpenChange(false);
      }}
      type="button"
    >
      <CheckIcon aria-hidden />
      {t("done")}
    </Button>
  );

  return isMobile ? (
    <Drawer onOpenChange={onOpenChange} open={open}>
      <DrawerContent className="max-h-[85dvh]">
        <DrawerHeader>
          <DrawerTitle>{t("title")}</DrawerTitle>
          <DrawerDescription>{t("desc")}</DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-1">
          <SettingsFields {...fields} />
        </div>
        <DrawerFooter className="pb-[max(env(safe-area-inset-bottom),1rem)]">
          {done}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  ) : (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        <SettingsFields {...fields} />
        <DialogFooter>{done}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
