import {
  ArrowRightIcon,
  HourglassIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ContentConfirmAction } from "@/components/confirm-action/content";
import { RoleFormat } from "@/components/role-format";
import { resolveRoleName } from "@/components/role-name";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useLastPresent } from "@/hooks/use-last-present";

import type { TemporaryAnswer } from "./role-draft";
import type { UserRoleRef } from "./user-roles-content";

const ANSWERS = ["keep", "end", "wait"] as const;

const AnswerForm = ({
  next,
  onAnswer,
  onOpenChange,
  role,
  until,
}: {
  next: UserRoleRef;
  onAnswer: (answer: TemporaryAnswer) => void;
  onOpenChange: (open: boolean) => void;
  role: UserRoleRef;
  until: null | string;
}) => {
  const t = useTranslations("admin.role_automation.roles_dialog.question");
  const locale = useLocale();
  const roleName = resolveRoleName(role, locale);
  const [answer, setAnswer] = React.useState<TemporaryAnswer>("keep");
  const titleId = React.useId();
  const descriptions: Record<TemporaryAnswer, string> = {
    end: t("end_desc", { role: roleName }),
    keep: t("keep_desc", { role: roleName }),
    wait: t("wait_desc", { role: resolveRoleName(next, locale) }),
  };

  return (
    <AlertDialogContent
      footer={
        <ContentConfirmAction
          onSubmit={() => {
            onAnswer(answer);
            onOpenChange(false);
          }}
          submitVariant="default"
          textSubmit={t("confirm")}
        />
      }
      size="sm"
    >
      <AlertDialogHeader>
        <div
          aria-hidden="true"
          className="mb-2 flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm"
        >
          <RoleFormat className="max-w-full" role={role} />
          <ArrowRightIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
            weight="duotone"
          />
          <RoleFormat className="max-w-full" role={next} />
        </div>
        <AlertDialogTitle className="text-xl" id={titleId}>
          {t("title", { role: roleName })}
        </AlertDialogTitle>
        <AlertDialogDescription>
          {until ? t("desc", { date: until }) : t("desc_no_date")}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <RadioGroup
        aria-labelledby={titleId}
        className="flex flex-col gap-0.5"
        onValueChange={value => {
          setAnswer(value as TemporaryAnswer);
        }}
        value={answer}
      >
        {ANSWERS.map(value => (
          <Label
            className="has-data-checked:bg-muted hover:not-has-data-checked:bg-muted/50 flex cursor-pointer items-start gap-3 rounded-lg p-3 font-normal transition-colors duration-150"
            key={value}
          >
            <RadioGroupItem className="mt-px" value={value} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium">{t(value)}</span>
              <span className="text-muted-foreground text-sm leading-snug wrap-anywhere">
                {descriptions[value]}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </AlertDialogContent>
  );
};

/**
 * Asks what happens to a temporary primary role once another role becomes
 * primary: keep it as a secondary role, end it, or wait for it.
 */
export const TemporaryPrimaryDialog = ({
  next: nextProp,
  onAnswer,
  onOpenChange,
  role,
  until,
}: {
  /** The role that becomes primary; `null` closes the dialog. */
  next: null | UserRoleRef;
  onAnswer: (answer: TemporaryAnswer) => void;
  onOpenChange: (open: boolean) => void;
  role: UserRoleRef;
  /** The formatted end date; `null` when the role has none. */
  until: null | string;
}) => {
  const next = useLastPresent(nextProp);

  return (
    <AlertDialog onOpenChange={onOpenChange} open={nextProp !== null}>
      {next === null ? null : (
        <AnswerForm
          next={next}
          onAnswer={onAnswer}
          onOpenChange={onOpenChange}
          role={role}
          until={until}
        />
      )}
    </AlertDialog>
  );
};

/** Confirms taking a temporary role away before its end. */
export const RemoveTemporaryRoleDialog = ({
  onConfirm,
  onOpenChange,
  open,
  role,
  until,
}: {
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  role: string;
  until: null | string;
}) => {
  const t = useTranslations("admin.role_automation.roles_dialog.remove");

  return (
    <ConfirmActionAlertDialog
      description={until ? t("desc", { date: until }) : t("desc_no_date")}
      icon={<HourglassIcon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={({ onClose }) => {
        onConfirm();
        onClose();
      }}
      open={open}
      textSubmit={
        <>
          <TrashIcon aria-hidden="true" weight="duotone" />
          {t("confirm")}
        </>
      }
      title={t("title", { role })}
    />
  );
};
