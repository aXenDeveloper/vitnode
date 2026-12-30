import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import {
  AutoForm,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { DialogCancel, DialogFooter } from "@vitnode/core/components/ui/dialog";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import type { Conversation } from "@/contract/conversations";
import type { ViewerProfile } from "@/contract/settings";

import { createGroup } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import {
  chatsKeys,
  conversationQueryOptions,
  refreshInbox,
  useViewerProfile,
} from "@/client/queries";
import { useViewerId } from "@/client/viewer";

import { newClientId } from "../thread/client-id";
import { GROUP_DESCRIPTION_MAX, GROUP_NAME_MAX } from "./limits";
import { MemberPicker } from "./member-picker";

/** Which of the viewer's limits stops them from creating a group now, if any. */
const useBlockedReason = (profile: ViewerProfile): null | string => {
  const t = useTranslations("@vitnode/chats.group.create.limit");
  const format = useFormatter();
  const { limits, settings } = profile;
  if (!settings.groupsEnabled || !limits.canCreateGroups) {
    return t("not_allowed");
  }
  if (
    limits.maxOwnedGroups !== null &&
    limits.ownedGroups >= limits.maxOwnedGroups
  ) {
    return t("owned", { max: limits.maxOwnedGroups });
  }
  if (limits.maxActive !== null && limits.active >= limits.maxActive) {
    return t("active", { max: limits.maxActive });
  }
  if (limits.newPerDay !== null && limits.startedToday >= limits.newPerDay) {
    return limits.nextStartAt
      ? t("daily_until", {
          max: limits.newPerDay,
          time: format.dateTime(new Date(limits.nextStartAt), {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        })
      : t("daily", { max: limits.newPerDay });
  }

  return null;
};

const Form = ({
  onCreated,
  profile,
}: {
  onCreated: (conversation: Conversation) => void;
  profile: ViewerProfile;
}) => {
  const t = useTranslations("@vitnode/chats.group.create");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const viewerId = useViewerId() ?? 0;
  const blocked = useBlockedReason(profile);
  const [people, setPeople] = React.useState<ContentPublicPerson[]>([]);
  // One id for as long as the form lives: a retry after a lost answer finds the same group.
  const [clientId] = React.useState(newClientId);

  if (blocked) {
    return (
      <Alert variant="warning">
        <AlertTitle>{t("limit.title")}</AlertTitle>
        <AlertDescription>{blocked}</AlertDescription>
      </Alert>
    );
  }

  return (
    <AutoForm
      fields={[
        {
          component: props => (
            <AutoFormInput
              {...props}
              autoComplete="off"
              label={t("name")}
              placeholder={t("name_placeholder")}
            />
          ),
          id: "name",
        },
        {
          component: props => (
            <AutoFormTextarea {...props} label={t("description")} />
          ),
          id: "description",
        },
        {
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t(props.field.value ? "history_on" : "history_off")}
              label={t("history")}
            />
          ),
          id: "shareHistory",
        },
      ]}
      formSchema={z.object({
        description: z.string().trim().max(GROUP_DESCRIPTION_MAX).default(""),
        name: z
          .string()
          .trim()
          .min(1, { error: t("name_required") })
          .max(GROUP_NAME_MAX)
          .default(""),
        shareHistory: z.boolean().default(false),
      })}
      layout={rendered => (
        <div className="flex flex-col gap-5">
          {rendered.name}
          {rendered.description}
          <MemberPicker
            max={profile.limits.maxGroupMembers - 1}
            onChange={setPeople}
            people={people}
          />
          {rendered.shareHistory}
          <DialogFooter>
            <DialogCancel />
            <AutoFormSubmitButton>
              <UsersThreeIcon aria-hidden="true" weight="duotone" />
              {t("submit")}
            </AutoFormSubmitButton>
          </DialogFooter>
        </div>
      )}
      onSubmit={async values => {
        try {
          const conversation = await createGroup({
            clientId,
            description: values.description || undefined,
            memberIds: people.map(person => person.id),
            name: values.name,
            shareHistory: values.shareHistory,
          });
          queryClient.setQueryData(
            conversationQueryOptions(viewerId, conversation.id).queryKey,
            conversation,
          );
          toast.success(t("created"), {
            description:
              people.length > 0
                ? t("created_desc", {
                    count: people.length,
                    name: values.name,
                  })
                : t("created_desc_empty", { name: values.name }),
          });
          await Promise.all([
            refreshInbox(queryClient, viewerId),
            queryClient.invalidateQueries({
              queryKey: chatsKeys.profile(viewerId),
            }),
          ]);
          onCreated(conversation);
        } catch (error) {
          toast.error(t("failed"), { description: errorText(error) });
        }
      }}
    />
  );
};

const CreateGroupForm = ({
  onCreated,
}: {
  onCreated: (conversation: Conversation) => void;
}) => {
  const query = useViewerProfile();
  const errorText = useChatsErrorText();
  const t = useTranslations("@vitnode/chats.group.create");
  if (query.data) return <Form onCreated={onCreated} profile={query.data} />;
  if (!query.isError) return <FormFieldsPendingSkeleton rows={4} />;

  return (
    <Alert variant="warning">
      <AlertTitle>{t("failed")}</AlertTitle>
      <AlertDescription>{errorText(query.error)}</AlertDescription>
    </Alert>
  );
};

export default CreateGroupForm;
