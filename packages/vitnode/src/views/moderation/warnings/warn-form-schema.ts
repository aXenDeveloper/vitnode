import { isRichTextDocument } from "@vitnode/api/content/rich-text/document";
import { richTextToPlainText } from "@vitnode/api/content/rich-text/plain-text";
import { WARNING_LIMITS } from "@vitnode/api/lib/moderation/warnings";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { DocumentDraft, MessageDraft } from "./warn-dialog-parts";
import type { ModcpWarningReason, WarningPreview } from "./warnings-api";

import { filledMessage, NO_REASON, reasonMessage } from "./warn-dialog-parts";

export const EXPIRATION_MODES = ["default", "never", "hours", "at"] as const;

export interface WarnFormValues {
  expirationAt?: null | string;
  expirationHours?: number;
  expirationMode?: (typeof EXPIRATION_MODES)[number];
  message?: MessageDraft;
  overrideNote?: string;
  points?: number;
  reasonId?: string;
  resolveReport?: boolean;
  staffNote?: DocumentDraft | null;
}

const documentSchema = z
  .looseObject({
    content: z.array(z.unknown()).optional(),
    type: z.literal("doc"),
  })
  .nullable();

/**
 * The warn form's rules, starting from the first reason. Points or an expiry
 * other than the reason's own need an explanation.
 */
export const useWarnFormSchema = ({
  permissions,
  reasons,
}: {
  permissions: WarningPreview["permissions"];
  reasons: ModcpWarningReason[];
}) => {
  const t = useTranslations("core.moderation.warn");
  const tConfirm = useTranslations("core.moderation.profile_card.confirm");
  const first = reasons[0];
  const reasonOf = (id: string | undefined) =>
    reasons.find(reason => String(reason.id) === id);
  const isOverridden = (values: WarnFormValues) =>
    (permissions.overridePoints &&
      values.points !== (reasonOf(values.reasonId)?.points ?? 0)) ||
    (values.expirationMode ?? "default") !== "default";

  const formSchema = z
    .object({
      reasonId: z
        .enum([NO_REASON, ...reasons.map(reason => String(reason.id))])
        .default(first ? String(first.id) : NO_REASON),
      points: z
        .number({ error: t("errors.invalid_points") })
        .int({ error: t("errors.invalid_points") })
        .min(0, { error: t("errors.invalid_points") })
        .max(WARNING_LIMITS.maxPoints, { error: t("errors.invalid_points") })
        .default(first?.points ?? 0),
      expirationMode: z.enum(EXPIRATION_MODES).default("default"),
      expirationHours: z
        .number({ error: t("errors.invalid_expiration") })
        .int({ error: t("errors.invalid_expiration") })
        .min(1, { error: t("errors.invalid_expiration") })
        .max(WARNING_LIMITS.maxDurationHours, {
          error: t("errors.invalid_expiration"),
        })
        .default(24),
      expirationAt: z.string().nullable().default(null),
      overrideNote: z
        .string()
        .trim()
        .max(WARNING_LIMITS.noteMaxLength, {
          error: tConfirm("reason_max", {
            count: WARNING_LIMITS.noteMaxLength,
          }),
        })
        .default(""),
      message: z
        .array(z.object({ languageCode: z.string(), value: documentSchema }))
        .default(reasonMessage(first))
        .superRefine((message, ctx) => {
          const filled = filledMessage(message);
          if (filled.length === 0) {
            ctx.addIssue({
              code: "custom",
              message: t("form.message_required"),
            });

            return;
          }
          const outOfRange = filled.some(item => {
            const length = richTextToPlainText(item.value).length;

            return (
              length < WARNING_LIMITS.messageMinLength ||
              length > WARNING_LIMITS.messageMaxLength
            );
          });
          if (outOfRange) {
            ctx.addIssue({
              code: "custom",
              message: t("form.message_length", {
                max: WARNING_LIMITS.messageMaxLength,
                min: WARNING_LIMITS.messageMinLength,
              }),
            });
          }
        }),
      staffNote: documentSchema
        .default(null)
        .refine(
          note =>
            !isRichTextDocument(note) ||
            richTextToPlainText(note).length <= WARNING_LIMITS.noteMaxLength,
          {
            message: t("form.staff_note_length", {
              max: WARNING_LIMITS.noteMaxLength,
            }),
          },
        ),
      resolveReport: z.boolean().default(false),
    })
    .superRefine((values, ctx) => {
      if (
        isOverridden(values) &&
        values.overrideNote.length < WARNING_LIMITS.explanationMinLength
      ) {
        ctx.addIssue({
          code: "custom",
          message: t("form.override_note_required"),
          path: ["overrideNote"],
        });
      }
      if (values.expirationMode === "at" && !values.expirationAt) {
        ctx.addIssue({
          code: "custom",
          message: t("form.expiration_at_required"),
          path: ["expirationAt"],
        });
      }
    });

  return { formSchema, isOverridden };
};
