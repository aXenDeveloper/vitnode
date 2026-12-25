import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ChatsPreferences, ViewerProfile } from "@/contract/settings";

import { updatePreferences } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, profileQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";

interface Change {
  /** The control's label, named in the toast. */
  label?: string;
  patch: Partial<ChatsPreferences>;
}

/**
 * Saves the viewer's chats preferences one control at a time. The new value
 * shows at once and goes back if the server refuses it; other controls keep
 * whatever was changed meanwhile.
 */
export const useSavePreferences = () => {
  const viewerId = useViewerId() ?? 0;
  const queryClient = useQueryClient();
  const errorText = useChatsErrorText();
  const t = useTranslations("@vitnode/chats.settings");
  const { queryKey } = profileQueryOptions(viewerId);

  const apply = (patch: Partial<ChatsPreferences>) => {
    queryClient.setQueryData<ViewerProfile>(
      queryKey,
      profile =>
        profile && {
          ...profile,
          preferences: { ...profile.preferences, ...patch },
        },
    );
  };

  const mutation = useMutation({
    mutationFn: async ({ patch }: Change) => await updatePreferences(patch),
    mutationKey: [...chatsKeys.profile(viewerId), "save"],
    onError: async (error, { patch }, previous) => {
      if (previous) {
        apply(
          Object.fromEntries(
            Object.keys(patch).map(key => [
              key,
              previous[key as keyof ChatsPreferences],
            ]),
          ),
        );
      }
      toast.error(t("save_failed"), { description: errorText(error) });
      await queryClient.invalidateQueries({ queryKey });
    },
    onMutate: async ({ patch }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous =
        queryClient.getQueryData<ViewerProfile>(queryKey)?.preferences;
      apply(patch);

      return previous;
    },
    onSuccess: (profile, { label, patch }) => {
      // Later changes are still on their way: keep what they show.
      queryClient.setQueryData<ViewerProfile>(queryKey, current =>
        current &&
        queryClient.isMutating({
          mutationKey: [...chatsKeys.profile(viewerId), "save"],
        }) > 1
          ? {
              ...profile,
              preferences: { ...current.preferences, ...pick(profile, patch) },
            }
          : profile,
      );
      if (label) {
        toast.success(t("saved"), {
          description: t("saved_desc", { setting: label }),
          id: "chats-preferences",
        });
      }
    },
    scope: { id: "chats-preferences" },
  });

  return {
    isSaving: mutation.isPending,
    save: (patch: Partial<ChatsPreferences>, label?: string) => {
      mutation.mutate({ label, patch });
    },
  };
};

const pick = (
  profile: ViewerProfile,
  patch: Partial<ChatsPreferences>,
): Partial<ChatsPreferences> =>
  Object.fromEntries(
    Object.keys(patch).map(key => [
      key,
      profile.preferences[key as keyof ChatsPreferences],
    ]),
  );
