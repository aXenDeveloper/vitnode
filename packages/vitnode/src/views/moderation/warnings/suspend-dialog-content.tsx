import { useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  isRichTextDocument,
  isRichTextEmpty,
} from "@vitnode/api/content/rich-text/document";
import { richTextToPlainText } from "@vitnode/api/content/rich-text/plain-text";
import { WARNING_LIMITS } from "@vitnode/api/lib/moderation/warnings";
import { ProhibitIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormEditor } from "@/components/form/fields/editor";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";

import type { SuspendBanSelection } from "./suspend-ban-fields";
import type { WarningFailure } from "./warnings-api";

import { SuspendBanField } from "./suspend-ban-fields";
import { filledMessage, Reveal } from "./warn-dialog-parts";
import { suspendMember } from "./warnings-api";

const DURATIONS = ["1d", "3d", "7d", "30d", "custom", "indefinite"] as const;

type Duration = (typeof DURATIONS)[number];

const DURATION_HOURS: Record<
  Exclude<Duration, "custom" | "indefinite">,
  number
> = {
  "1d": 24,
  "3d": 72,
  "7d": 24 * 7,
  "30d": 24 * 30,
};

const BAN_SCOPES = ["all", "registration"] as const;

const documentSchema = z
  .looseObject({
    content: z.array(z.unknown()).optional(),
    type: z.literal("doc"),
  })
  .nullable();

const endsAtOf = (duration: Duration, custom: null | string) => {
  if (duration === "indefinite") return null;
  if (duration === "custom") return custom;
  return new Date(
    Date.now() + DURATION_HOURS[duration] * 60 * 60 * 1000,
  ).toISOString();
};

const useFailureMessage = () => {
  const t = useTranslations("core.moderation.suspend.errors");

  return (failure: WarningFailure) => {
    switch (failure) {
      case "forbidden":
      case "invalid_duration":
      case "protected":
      case "self":
      case "unknown_ip":
      case "user_not_found":
        return t(failure);
      default:
        return t("unknown");
    }
  };
};

const RevealWhenCustom = ({ children }: { children: React.ReactNode }) => {
  const { form } = useFormApi();
  const open = useSelector(
    form.store,
    state => (state.values as { duration?: Duration }).duration === "custom",
  );

  return <Reveal open={open}>{children}</Reveal>;
};

export interface SuspendDialogContentProps {
  onClose: () => void;
  user: { id: number; name: string };
}

/**
 * The suspend form: how long, the message the member reads (one per
 * language), a private staff note, "Sign out everywhere" and the optional
 * "Also ban" section. Loads lazily inside `SuspendDialog`; the server checks
 * the permission, the member and every banned IP again.
 */
export const SuspendDialogContent = ({
  onClose,
  user,
}: SuspendDialogContentProps) => {
  const t = useTranslations("core.moderation.suspend");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const failure = useFailureMessage();
  const [ban, setBan] = React.useState<SuspendBanSelection>({
    email: false,
    ips: [],
  });

  const formSchema = z
    .object({
      duration: z.enum(DURATIONS).default("7d"),
      endsAt: z.string().nullable().default(null),
      message: z
        .array(z.object({ languageCode: z.string(), value: documentSchema }))
        .default([])
        .superRefine((message, ctx) => {
          const filled = filledMessage(message);
          if (filled.length === 0) {
            ctx.addIssue({ code: "custom", message: t("message_required") });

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
              message: t("message_length", {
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
            message: t("staff_note_length", {
              max: WARNING_LIMITS.noteMaxLength,
            }),
          },
        ),
      revokeSessions: z.boolean().default(true),
      banScope: z.enum(BAN_SCOPES).default("all"),
    })
    .superRefine((values, ctx) => {
      if (values.duration === "custom" && !values.endsAt) {
        ctx.addIssue({
          code: "custom",
          message: t("ends_at_required"),
          path: ["endsAt"],
        });
      }
    });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const endsAt = endsAtOf(values.duration, values.endsAt);
    const banned = ban.email || ban.ips.length > 0;
    const result = await suspendMember({
      ban: banned
        ? { email: ban.email, ips: ban.ips, scope: values.banScope }
        : null,
      endsAt,
      message: filledMessage(values.message),
      revokeSessions: values.revokeSessions,
      staffNote:
        isRichTextDocument(values.staffNote) &&
        !isRichTextEmpty(values.staffNote)
          ? values.staffNote
          : null,
      userId: user.id,
    });
    if (!result.ok) {
      toast.error(t("errors.title"), { description: failure(result.failure) });

      return;
    }

    const { data } = result;
    toast.success(t("done.title"), {
      description: [
        data.endsAt
          ? t("done.until", {
              endsAt: format.dateTime(new Date(data.endsAt), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
              name: user.name,
            })
          : t("done.indefinite", { name: user.name }),
        data.banIds.length > 0
          ? t("done.bans", { count: data.banIds.length })
          : null,
      ]
        .filter(Boolean)
        .join(" "),
    });
    await queryClient.invalidateQueries({
      queryKey: ["vitnode", "moderation"],
    });
    onClose();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "duration",
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("duration")}
              labels={DURATIONS.map(duration => ({
                label: t(`durations.${duration}`),
                value: duration,
              }))}
            />
          ),
        },
        {
          id: "endsAt",
          component: props => (
            <AutoFormDateTime {...props} label={t("ends_at")} />
          ),
        },
        {
          id: "message",
          component: props => (
            <AutoFormEditor
              {...props}
              className="min-h-32"
              collapsed
              description={t("message_desc")}
              format="json"
              label={t("message")}
              multiLang
              placeholder={t("message_placeholder")}
            />
          ),
        },
        {
          id: "staffNote",
          component: props => (
            <AutoFormEditor
              {...props}
              className="min-h-24"
              collapsed
              description={t("staff_note_desc")}
              format="json"
              label={t("staff_note")}
              placeholder={t("staff_note_placeholder")}
            />
          ),
        },
        {
          id: "revokeSessions",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("revoke_sessions_desc")}
              label={t("revoke_sessions")}
            />
          ),
        },
        {
          id: "banScope",
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("ban.scope")}
              labels={BAN_SCOPES.map(scope => ({
                label: t(`ban.scopes.${scope}`),
                value: scope,
              }))}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-6">
            <DialogHeader>
              <DialogTitle className="pe-10 text-balance">
                {t("title", { name: user.name })}
              </DialogTitle>
              <DialogDescription className="leading-relaxed text-pretty">
                {t("desc")}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col">
              {rendered.duration}
              <RevealWhenCustom>{rendered.endsAt}</RevealWhenCustom>
            </div>
            {rendered.message}
            {rendered.staffNote}
            {rendered.revokeSessions}
            <SuspendBanField
              onChange={setBan}
              scopeField={rendered.banScope}
              userId={user.id}
              value={ban}
            />
          </div>
          <DialogFooter className="m-0 flex-col-reverse gap-2 sm:flex-row">
            <DialogClose render={<Button variant="ghost" />}>
              {t("cancel")}
            </DialogClose>
            <AutoFormSubmitButton variant="destructive">
              <ProhibitIcon aria-hidden="true" />
              {t("submit")}
            </AutoFormSubmitButton>
          </DialogFooter>
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default SuspendDialogContent;
