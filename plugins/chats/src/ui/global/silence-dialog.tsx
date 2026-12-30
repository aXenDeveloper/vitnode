import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { MicrophoneSlashIcon } from "@phosphor-icons/react/ssr";
import {
  AutoForm,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import { silenceMember } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { ChatsRequestError } from "@/client/transport";
import { displayName } from "@/ui/inbox/conversation-label";
import { inMinutes } from "@/ui/settings/local-time";

const DURATIONS = ["10", "60", "1440", "10080", "43200"] as const;

/** Stops a member from writing in the global chat for a while, with a reason for the moderation log. */
export const SilenceDialog = ({
  onOpenChange,
  open,
  person,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  person: ContentPublicPerson;
}) => {
  const t = useTranslations("@vitnode/chats.global.silence");
  const format = useFormatter();
  const errorText = useChatsErrorText();
  const name = displayName(person);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title", { name })}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        <AutoForm
          fields={[
            {
              component: props => (
                <AutoFormSelect
                  {...props}
                  label={t("duration")}
                  labels={DURATIONS.map(value => ({
                    label: t(`duration_${value}`),
                    value,
                  }))}
                />
              ),
              id: "minutes",
            },
            {
              component: props => (
                <AutoFormTextarea {...props} label={t("reason")} />
              ),
              id: "reason",
            },
          ]}
          formSchema={z.object({
            minutes: z.enum(DURATIONS).default("60"),
            reason: z
              .string()
              .trim()
              .min(3, { error: t("reason_required") })
              .max(500)
              .default(""),
          })}
          layout={rendered => (
            <div className="flex flex-col gap-5">
              {rendered.minutes}
              {rendered.reason}
              <DialogFooter>
                <DialogCancel />
                <AutoFormSubmitButton variant="destructive">
                  <MicrophoneSlashIcon aria-hidden="true" weight="duotone" />
                  {t("submit")}
                </AutoFormSubmitButton>
              </DialogFooter>
            </div>
          )}
          onSubmit={async values => {
            const minutes = Number(values.minutes);
            try {
              await silenceMember({
                minutes,
                reason: values.reason,
                userId: person.id,
              });
            } catch (error) {
              toast.error(t("failed"), {
                description:
                  error instanceof ChatsRequestError &&
                  error.code === "not_allowed"
                    ? t("staff")
                    : errorText(error),
              });

              return;
            }
            toast.success(t("done"), {
              description: t("done_desc", {
                name,
                time: format.dateTime(new Date(inMinutes(minutes)), {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              }),
            });
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};
