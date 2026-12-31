import type { ModerationReportResolution } from "@vitnode/api/lib/moderation/const";

import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  MODERATION_LIMITS,
  MODERATION_REPORT_RESOLUTIONS,
} from "@vitnode/api/lib/moderation/const";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLastPresent } from "@/hooks/use-last-present";

import type { ModerationResult, ReportState } from "../moderation-mutations";

import { reopenReport, resolveReport } from "../moderation-mutations";
import { useReasonSchema } from "../use-reason-schema";

export const useReportFailure = () => {
  const t = useTranslations("core.moderation.modcp.detail.errors");

  return (result: ModerationResult<unknown>): boolean => {
    if (result.ok) return false;
    const known = [
      "already_claimed",
      "assignee_not_eligible",
      "conflict",
      "forbidden",
      "note_not_found",
      "report_closed",
      "report_open",
      "target_gone",
    ] as const;
    const key = (known as readonly string[]).includes(result.failure)
      ? (result.failure as (typeof known)[number])
      : "unknown";
    toast.error(t("title"), { description: t(key) });

    return true;
  };
};

export const ResolveReportForm = ({
  defaultResolution,
  expectedVersion,
  id,
  onDone,
}: {
  defaultResolution?: ModerationReportResolution;
  expectedVersion: number;
  id: number;
  onDone: (saved: boolean) => Promise<void>;
}) => {
  const t = useTranslations("core.moderation");
  const fail = useReportFailure();
  const resolution = z.enum(MODERATION_REPORT_RESOLUTIONS);
  const formSchema = z.object({
    resolution: defaultResolution
      ? resolution.default(defaultResolution)
      : resolution,
    explanation: z
      .string()
      .trim()
      .max(MODERATION_LIMITS.noteMaxLength)
      .optional(),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await resolveReport({
      expectedVersion,
      explanation: values.explanation === "" ? undefined : values.explanation,
      id,
      resolution: values.resolution,
    });
    if (fail(result)) {
      await onDone(false);

      return;
    }
    toast.success(t("modcp.detail.resolve.success"), {
      description: t("modcp.detail.resolve.success_desc"),
    });
    await onDone(true);
  };

  return (
    <AutoForm
      className="flex flex-col gap-4"
      fields={[
        {
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("modcp.detail.resolve.resolution")}
              labels={MODERATION_REPORT_RESOLUTIONS.map(value => ({
                description: t(`resolution_descs.${value}`),
                label: t(`resolutions.${value}`),
                value,
              }))}
            />
          ),
          id: "resolution",
        },
        {
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("modcp.detail.resolve.explanation_desc")}
              label={t("modcp.detail.resolve.explanation")}
              maxLength={MODERATION_LIMITS.noteMaxLength}
            />
          ),
          id: "explanation",
        },
      ]}
      formSchema={formSchema}
      onSubmit={onSubmit}
      submitButtonProps={{
        children: (
          <>
            <CheckCircleIcon aria-hidden="true" weight="duotone" />
            {t("modcp.detail.resolve.submit")}
          </>
        ),
      }}
    />
  );
};

export const ReopenReportForm = ({
  expectedVersion,
  id,
  onDone,
  onReopened,
}: {
  expectedVersion: number;
  id: number;
  onDone: (saved: boolean) => Promise<void>;
  onReopened?: (state: ReportState) => Promise<void>;
}) => {
  const t = useTranslations("core.moderation.modcp.detail.reopen");
  const fail = useReportFailure();
  const formSchema = z.object({
    reason: useReasonSchema(
      MODERATION_LIMITS.explanationMinLength,
      MODERATION_LIMITS.noteMaxLength,
    ),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await reopenReport({
      expectedVersion,
      id,
      reason: values.reason,
    });
    if (!fail(result)) {
      toast.success(t("success"), { description: t("success_desc") });
      if (result.ok) await onReopened?.(result.data);
    }
    await onDone(result.ok);
  };

  return (
    <AutoForm
      className="flex flex-col gap-4"
      fields={[
        {
          component: props => (
            <AutoFormTextarea
              {...props}
              label={t("reason")}
              maxLength={MODERATION_LIMITS.noteMaxLength}
            />
          ),
          id: "reason",
        },
      ]}
      formSchema={formSchema}
      onSubmit={onSubmit}
      submitButtonProps={{
        children: (
          <>
            <ArrowCounterClockwiseIcon aria-hidden="true" />
            {t("submit")}
          </>
        ),
      }}
    />
  );
};

/** The resolve or reopen form of one report, in a dialog. */
export const ReportFormDialog = ({
  defaultResolution,
  kind: openKind,
  onClose,
  report: openReport,
  ...actions
}: Pick<
  React.ComponentProps<typeof ReopenReportForm>,
  "onDone" | "onReopened"
> &
  Pick<React.ComponentProps<typeof ResolveReportForm>, "defaultResolution"> & {
    kind: "reopen" | "resolve" | null;
    onClose: () => void;
    report: null | { id: number; version: number };
  }) => {
  const t = useTranslations("core.moderation.modcp.detail");
  const kind = useLastPresent(openKind);
  const report = useLastPresent(openReport);
  const id = report?.id ?? 0;

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={openKind !== null}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {kind === "reopen"
              ? t("reopen.dialog_title", { id })
              : t("resolve.dialog_title", { id })}
          </DialogTitle>
          <DialogDescription>
            {kind === "reopen"
              ? t("reopen.dialog_desc")
              : t("resolve.success_desc")}
          </DialogDescription>
        </DialogHeader>
        {report && kind === "reopen" ? (
          <ReopenReportForm
            {...actions}
            expectedVersion={report.version}
            id={id}
          />
        ) : null}
        {report && kind === "resolve" ? (
          <ResolveReportForm
            defaultResolution={defaultResolution}
            expectedVersion={report.version}
            id={id}
            onDone={actions.onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
