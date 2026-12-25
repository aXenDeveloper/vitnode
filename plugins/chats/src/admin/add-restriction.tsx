import { MicrophoneSlashIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import {
  AutoForm,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormUser } from "@vitnode/core/components/form/fields/input-users";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { searchAdminUsersInBrowser } from "@vitnode/core/views/admin/views/core/users/list/users-query";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import { useChatsErrorText } from "@/client/error-text";
import { ChatsRequestError } from "@/client/transport";

import { addRestriction, restrictionsRoot } from "./admin-api";

const DURATIONS = ["1440", "10080", "43200"] as const;

/** Silences a member in the global chat from the AdminCP. */
export const AddRestriction = () => {
  const t = useTranslations("@vitnode/chats.admin.restrictions");
  const format = useFormatter();
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = React.useState(false);
  const names = React.useRef(new Map<number, string>());

  return (
    <Dialog onOpenChange={setIsOpen} open={isOpen}>
      <Button
        onClick={() => {
          setIsOpen(true);
        }}
      >
        <MicrophoneSlashIcon aria-hidden="true" weight="duotone" />
        {t("add")}
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("add")}</DialogTitle>
          <DialogDescription>{t("add_desc")}</DialogDescription>
        </DialogHeader>
        <AutoForm
          fields={[
            {
              component: props => (
                <AutoFormUser
                  {...props}
                  label={t("member")}
                  search={async text => {
                    const found = await searchAdminUsersInBrowser(text);
                    for (const user of found) {
                      names.current.set(user.id, user.name);
                    }

                    return found;
                  }}
                  searchPlaceholder={t("member_search")}
                />
              ),
              id: "userId",
            },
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
                <AutoFormTextarea
                  {...props}
                  description={t("reason_desc")}
                  label={t("reason")}
                />
              ),
              id: "reason",
            },
          ]}
          formSchema={z.object({
            minutes: z.enum(DURATIONS).default("1440"),
            reason: z
              .string()
              .trim()
              .min(3, { error: t("reason_required") })
              .max(500)
              .default(""),
            userId: z
              .number({ error: t("member_required") })
              .int()
              .positive(),
          })}
          layout={rendered => (
            <div className="flex flex-col gap-5">
              {rendered.userId}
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
            try {
              const added = await addRestriction({
                minutes: Number(values.minutes),
                reason: values.reason,
                userId: values.userId,
              });
              toast.success(t("added"), {
                description: t("added_desc", {
                  name: names.current.get(values.userId) ?? "",
                  time: format.dateTime(new Date(added.expiresAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                }),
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
            setIsOpen(false);
            await queryClient.invalidateQueries({
              queryKey: restrictionsRoot(),
            });
          }}
        />
      </DialogContent>
    </Dialog>
  );
};
