import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  BellSlashIcon,
  BellRingingIcon,
  CaretDownIcon,
  DeviceMobileIcon,
  EnvelopeIcon,
  ListIcon,
  LockIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { RevealPanel } from "@/components/reveal-panel";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { lineIcon } from "@/lib/line-icon";
import { NotificationTypeIcon } from "@/views/notifications/type-icon";

import type {
  NotificationsAdminActions,
  NotificationTypePolicyPatch,
} from "./notifications-mutations";
import type { AdminNotificationType } from "./notifications-query";
import type { TypeChoices } from "./type-policy";

import {
  applyPatch,
  choicesOf,
  EMAIL_CHOICES,
  emailPatch,
  isSentNowhere,
  LIST_CHOICES,
  listPatch,
  PUSH_CHOICES,
  pushPatch,
} from "./type-policy";

const ListLineIcon = lineIcon(ListIcon);

const SummaryChip = ({
  Icon,
  label,
  muted,
  value,
}: {
  Icon: PhosphorIcon;
  label: string;
  muted: boolean;
  value: string;
}) => (
  <li
    className={cn(
      "flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium @4xl/notification-type:px-0 @4xl/notification-type:text-sm",
      muted
        ? "text-muted-foreground"
        : "bg-muted text-foreground @4xl/notification-type:bg-transparent",
    )}
  >
    <Icon
      aria-hidden
      className={cn(
        "size-3.5 shrink-0 @4xl/notification-type:hidden",
        !muted && "text-primary",
      )}
      weight="duotone"
    />
    <span className="sr-only">{label}:</span>
    {value}
  </li>
);

const ChoiceGroup = <V extends string>({
  disabled,
  Icon,
  legend,
  note,
  onChange,
  options,
  value,
}: {
  disabled: boolean;
  Icon: PhosphorIcon;
  legend: string;
  note?: string;
  onChange: (value: V) => void;
  options: readonly { hint: string; label: string; value: V }[];
  value: V;
}) => {
  return (
    <fieldset className="flex min-w-0 flex-col" disabled={disabled}>
      <legend className="mb-3 flex items-center gap-2 text-sm font-medium">
        <Icon
          aria-hidden
          className="text-muted-foreground size-4"
          weight="duotone"
        />
        {legend}
      </legend>
      <RadioGroup
        className="gap-2"
        disabled={disabled}
        onValueChange={next => {
          const picked = options.find(option => option.value === next);
          if (picked) onChange(picked.value);
        }}
        value={value}
      >
        {options.map(option => (
          <Label
            className={cn(
              "bg-card text-card-foreground flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-[border-color,box-shadow] duration-150 ease-out",
              "has-data-checked:border-primary/60 has-data-checked:bg-primary/5 has-disabled:cursor-not-allowed has-disabled:opacity-70",
              "[@media(hover:hover)]:hover:border-foreground/20",
            )}
            key={option.value}
          >
            <RadioGroupItem className="mt-0.5" value={option.value} />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{option.label}</span>
              <span className="text-muted-foreground text-xs leading-relaxed">
                {option.hint}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
      {note ? (
        <p className="text-muted-foreground mt-2 text-xs leading-relaxed text-pretty">
          {note}
        </p>
      ) : null}
    </fieldset>
  );
};

const TypeBadges = ({
  choices,
  missingEmailTemplate,
  sentNowhere,
  type,
}: {
  choices: TypeChoices;
  missingEmailTemplate: boolean;
  sentNowhere: boolean;
  type: AdminNotificationType;
}) => {
  const t = useTranslations("admin.system.notifications.types");
  const lockBadge = type.mandatory
    ? t("badges.mandatory")
    : choices.memberCanEdit
      ? null
      : t("badges.locked");

  if (!lockBadge && !sentNowhere && !type.grouped && !missingEmailTemplate) {
    return null;
  }

  return (
    <span className="flex flex-wrap gap-1">
      {lockBadge ? (
        <Badge variant="outline">
          <LockIcon aria-hidden weight="duotone" />
          {lockBadge}
        </Badge>
      ) : null}
      {sentNowhere ? (
        <Badge variant="secondary">{t("badges.nowhere")}</Badge>
      ) : null}
      {type.grouped ? (
        <Badge variant="secondary">{t("badges.grouped")}</Badge>
      ) : null}
      {missingEmailTemplate ? (
        <Badge variant="warning">{t("badges.no_template")}</Badge>
      ) : null}
    </span>
  );
};

const TypeSummaryChips = ({
  choices,
  type,
}: {
  choices: TypeChoices;
  type: AdminNotificationType;
}) => {
  const t = useTranslations("admin.system.notifications.types");
  const short = {
    available: t("summary.available"),
    default_off: t("summary.off"),
    default_on: t("summary.on"),
    disabled: t("summary.disabled"),
  };

  return (
    <ul
      aria-label={t("summary.label", { type: type.label })}
      className="flex flex-wrap gap-1.5 @4xl/notification-type:grid @4xl/notification-type:w-96 @4xl/notification-type:grid-cols-3 @4xl/notification-type:gap-3"
    >
      <SummaryChip
        Icon={ListLineIcon}
        label={t("summary.list")}
        muted={choices.list === "disabled"}
        value={short[choices.list]}
      />
      <SummaryChip
        Icon={DeviceMobileIcon}
        label={t("summary.push")}
        muted={choices.push === "disabled"}
        value={short[choices.push]}
      />
      <SummaryChip
        Icon={EnvelopeIcon}
        label={t("summary.email")}
        muted={choices.email === null || choices.email === "disabled"}
        value={
          choices.email === null
            ? t("summary.unsupported")
            : short[choices.email]
        }
      />
    </ul>
  );
};

const TypeItem = ({
  canEdit,
  isOpen,
  onToggle,
  onUpdate,
  type: initial,
}: {
  canEdit: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onUpdate: NotificationsAdminActions["updateTypePolicy"];
  type: AdminNotificationType;
}) => {
  const t = useTranslations("admin.system.notifications.types");
  const tError = useTranslations("core.global.errors");
  const panelId = React.useId();
  const memberId = React.useId();
  const [, startTransition] = React.useTransition();
  const [type, applyOptimistic] = React.useOptimistic(initial, applyPatch);
  const choices = choicesOf(type);
  const sentNowhere = isSentNowhere(choices);
  const missingEmailTemplate =
    type.emailSupported && !type.emailAvailable && choices.email !== "disabled";
  const locked = !canEdit;

  const save = (patch: NotificationTypePolicyPatch) => {
    startTransition(async () => {
      applyOptimistic(patch);
      const mutation = await onUpdate(type.id, patch);

      if (mutation.error !== undefined) {
        toast.error(tError("title"), {
          description: tError("internal_server_error"),
        });

        return;
      }

      toast.success(t("success"), {
        description: t("success_desc", { type: type.label }),
      });
    });
  };

  const listOptions = LIST_CHOICES.map(value => ({
    hint: t(`list.${value}.hint`),
    label: t(`list.${value}.label`),
    value,
  }));
  const pushOptions = PUSH_CHOICES.map(value => ({
    hint: t(`push.${value}.hint`),
    label: t(`push.${value}.label`),
    value,
  }));
  const emailOptions = EMAIL_CHOICES.map(value => ({
    hint: t(`email.${value}.hint`),
    label: t(`email.${value}.label`),
    value,
  }));

  return (
    <li>
      <div
        className={cn(
          "has-focus-visible:ring-ring/50 hover:bg-muted/50 relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-3 transition-colors duration-150 ease-out has-focus-visible:ring-3 has-focus-visible:ring-inset @4xl/notification-type:grid-cols-[minmax(0,1fr)_auto_auto] @4xl/notification-type:px-4",
          isOpen && "bg-muted/50",
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <NotificationTypeIcon icon={type.icon} />
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h3
              className={cn(
                "text-sm leading-snug font-medium text-pretty wrap-anywhere",
                sentNowhere && "text-muted-foreground",
              )}
            >
              <button
                aria-controls={panelId}
                aria-expanded={isOpen}
                className="cursor-pointer text-start outline-none after:absolute after:inset-0"
                onClick={onToggle}
                type="button"
              >
                {type.label}
              </button>
            </h3>
            <TypeBadges
              choices={choices}
              missingEmailTemplate={missingEmailTemplate}
              sentNowhere={sentNowhere}
              type={type}
            />
          </div>
        </div>
        <div className="col-span-full @4xl/notification-type:col-span-1">
          <TypeSummaryChips choices={choices} type={type} />
        </div>
        <CaretDownIcon
          aria-hidden
          className={cn(
            "text-muted-foreground ease-fluid col-start-2 row-start-1 size-4 transition-transform duration-200 motion-reduce:transition-none @4xl/notification-type:col-start-3",
            isOpen && "rotate-180",
          )}
        />
      </div>

      <RevealPanel className="overflow-y-clip" id={panelId} open={isOpen}>
        <div className="flex flex-col gap-4 border-t p-3 @xl/notification-type:p-4">
          <div className="flex items-start justify-between gap-4">
            <Label
              className="flex flex-col items-start gap-1 font-normal"
              htmlFor={memberId}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <LockIcon
                  aria-hidden
                  className="text-muted-foreground size-4"
                  weight="duotone"
                />
                {t("member_can_edit.label")}
              </span>
              <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
                {type.mandatory
                  ? t("member_can_edit.mandatory")
                  : t("member_can_edit.desc")}
              </span>
            </Label>
            <Switch
              checked={choices.memberCanEdit}
              disabled={locked || type.mandatory}
              id={memberId}
              onCheckedChange={memberCanEdit => {
                save({ memberCanEdit });
              }}
            />
          </div>

          <div className="grid gap-4 @4xl/notification-type:grid-cols-3">
            <ChoiceGroup
              disabled={locked || type.mandatory}
              Icon={ListLineIcon}
              legend={t("list.legend")}
              note={type.mandatory ? t("list.mandatory") : undefined}
              onChange={choice => {
                save(listPatch(choice));
              }}
              options={listOptions}
              value={choices.list}
            />
            <ChoiceGroup
              disabled={locked}
              Icon={DeviceMobileIcon}
              legend={t("push.legend")}
              note={t("push.note")}
              onChange={choice => {
                save(pushPatch(choice));
              }}
              options={pushOptions}
              value={choices.push}
            />
            {choices.email === null ? (
              <div className="flex min-w-0 flex-col">
                <p className="mb-3 flex items-center gap-2 text-sm font-medium">
                  <EnvelopeIcon
                    aria-hidden
                    className="text-muted-foreground size-4"
                    weight="duotone"
                  />
                  {t("email.legend")}
                </p>
                <p className="text-muted-foreground rounded-lg border border-dashed p-3 text-sm leading-relaxed">
                  {t("email.unsupported")}
                </p>
              </div>
            ) : (
              <ChoiceGroup
                disabled={locked}
                Icon={EnvelopeIcon}
                legend={t("email.legend")}
                onChange={choice => {
                  save(emailPatch(choice, type));
                }}
                options={emailOptions}
                value={choices.email}
              />
            )}
          </div>
          <code className="text-muted-foreground text-xs wrap-anywhere">
            {type.id}
          </code>
        </div>
      </RevealPanel>
    </li>
  );
};

export const NotificationsTypesSection = ({
  actions,
  canEdit,
  types,
}: {
  actions: NotificationsAdminActions;
  canEdit: boolean;
  types: AdminNotificationType[];
}) => {
  const t = useTranslations("admin.system.notifications.types");
  const [openId, setOpenId] = React.useState<null | string>(null);
  const groups = Map.groupBy(types, type => type.pluginId);

  return (
    <section aria-label={t("title")} className="flex flex-col gap-4">
      {canEdit ? null : (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("read_only")}
        </p>
      )}

      {types.length === 0 ? (
        <Card>
          <CardPanel>
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon" illustration="notifications">
                  <BellSlashIcon aria-hidden weight="duotone" />
                </EmptyMedia>
                <EmptyTitle>{t("empty.title")}</EmptyTitle>
                <EmptyDescription>{t("empty.desc")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardPanel>
        </Card>
      ) : (
        Array.from(groups, ([pluginId, entries]) => (
          <Card key={pluginId} className="@container/notification-type">
            <CardHeader>
              <CardIcon>
                <BellRingingIcon aria-hidden weight="duotone" />
              </CardIcon>
              <CardTitle
                render={<h2 />}
                className="flex flex-wrap items-center gap-2"
              >
                {pluginId}
                <Badge variant="secondary">{entries.length}</Badge>
              </CardTitle>
              <CardAction className="text-muted-foreground hidden pe-8 text-xs font-medium @4xl/notification-type:block">
                <div className="grid w-96 grid-cols-3 gap-3">
                  <span>{t("summary.list")}</span>
                  <span>{t("summary.push")}</span>
                  <span>{t("summary.email")}</span>
                </div>
              </CardAction>
            </CardHeader>
            <CardPanel render={<ul />}>
              {entries.map(type => (
                <TypeItem
                  canEdit={canEdit}
                  isOpen={openId === type.id}
                  key={type.id}
                  onToggle={() => {
                    setOpenId(current =>
                      current === type.id ? null : type.id,
                    );
                  }}
                  onUpdate={actions.updateTypePolicy}
                  type={type}
                />
              ))}
            </CardPanel>
          </Card>
        ))
      )}
    </section>
  );
};
