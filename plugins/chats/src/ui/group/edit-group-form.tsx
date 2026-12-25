import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import {
  AutoForm,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { DialogCancel, DialogFooter } from "@vitnode/core/components/ui/dialog";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { Conversation } from "@/contract/conversations";

import { ChatsRequestError, updateGroup } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import {
  chatsKeys,
  conversationQueryOptions,
  refreshInbox,
} from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { GroupAvatarRow } from "./avatar-row";
import { GROUP_DESCRIPTION_MAX, GROUP_NAME_MAX } from "./limits";

const EditGroupForm = ({
  conversation,
  onSaved,
}: {
  conversation: Conversation;
  onSaved: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.group");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const viewerId = useViewerId() ?? 0;
  const isOwner = conversation.viewer.role === "owner";

  return (
    <div className="flex flex-col gap-5">
      <GroupAvatarRow conversation={conversation} />
      <AutoForm
        fields={[
          {
            component: props => (
              <AutoFormInput
                {...props}
                autoComplete="off"
                label={t("create.name")}
              />
            ),
            id: "name",
          },
          {
            component: props => (
              <AutoFormTextarea {...props} label={t("create.description")} />
            ),
            id: "description",
          },
          {
            component: props => (
              <AutoFormSwitch
                {...props}
                description={t(
                  props.field.value
                    ? "create.history_on"
                    : "create.history_off",
                )}
                label={t("create.history")}
              />
            ),
            hidden: () => !isOwner,
            id: "shareHistory",
          },
        ]}
        formSchema={z.object({
          description: z
            .string()
            .trim()
            .max(GROUP_DESCRIPTION_MAX)
            .default(conversation.description ?? ""),
          name: z
            .string()
            .trim()
            .min(1, { error: t("create.name_required") })
            .max(GROUP_NAME_MAX)
            .default(conversation.name ?? ""),
          shareHistory: z.boolean().default(conversation.shareHistory),
        })}
        layout={rendered => (
          <div className="flex flex-col gap-5">
            {rendered.name}
            {rendered.description}
            {rendered.shareHistory}
            <DialogFooter>
              <DialogCancel />
              <AutoFormSubmitButton>
                <FloppyDiskIcon aria-hidden="true" weight="duotone" />
                {t("edit.submit")}
              </AutoFormSubmitButton>
            </DialogFooter>
          </div>
        )}
        onSubmit={async values => {
          try {
            const updated = await updateGroup(conversation.id, {
              description: values.description || null,
              name: values.name,
              ...(isOwner ? { shareHistory: values.shareHistory } : {}),
              version: conversation.version,
            });
            queryClient.setQueryData(
              conversationQueryOptions(viewerId, conversation.id).queryKey,
              updated,
            );
            toast.success(t("edit.saved"), {
              description: t("edit.saved_desc", { name: values.name }),
            });
            onSaved();
            await refreshInbox(queryClient, viewerId);
          } catch (error) {
            const isConflict =
              error instanceof ChatsRequestError && error.code === "conflict";
            toast.error(t("edit.failed"), {
              description: isConflict ? t("edit.conflict") : errorText(error),
            });
            // The newer version arrives, so saving again is a decision made knowing it.
            if (isConflict) {
              await queryClient.invalidateQueries({
                queryKey: chatsKeys.conversation(viewerId, conversation.id),
              });
            }
          }
        }}
      />
    </div>
  );
};

export default EditGroupForm;
