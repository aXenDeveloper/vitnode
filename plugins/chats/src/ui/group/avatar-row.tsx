import { ImageIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { setGroupAvatar } from "@/client/api";
import { ConversationAvatar } from "@/ui/inbox/conversation-avatar";

import { useGroupAction } from "./use-group-action";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_MB = 2;

/** The group's picture. Unlike the form under it, it saves as soon as one is chosen. */
export const GroupAvatarRow = ({
  conversation,
}: {
  conversation: Conversation;
}) => {
  const t = useTranslations("@vitnode/chats.group.edit");
  const run = useGroupAction(conversation.id);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const errorId = React.useId();
  const [error, setError] = React.useState<null | string>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  const save = async (file: File | null) => {
    setIsSaving(true);
    await run(async () => await setGroupAvatar(conversation.id, file), {
      description: t(file ? "avatar_saved_desc" : "avatar_removed_desc"),
      title: t(file ? "avatar_saved" : "avatar_removed"),
    });
    setIsSaving(false);
  };

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) {
      setError(t("avatar_type"));

      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(t("avatar_size", { size: MAX_MB }));

      return;
    }
    setError(null);
    void save(file);
  };

  return (
    <div className="flex items-center gap-4">
      <ConversationAvatar conversation={conversation} people={{}} size={64} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-sm font-medium">{t("avatar")}</span>
        <div className="flex flex-wrap gap-2">
          <input
            accept={TYPES.join(",")}
            className="hidden"
            onChange={event => {
              pick(event.target.files?.[0]);
              // The same file can be chosen again after an error.
              event.target.value = "";
            }}
            ref={inputRef}
            type="file"
          />
          <Button
            aria-describedby={errorId}
            isLoading={isSaving}
            onClick={() => inputRef.current?.click()}
            size="sm"
            type="button"
            variant="outline"
          >
            <ImageIcon aria-hidden="true" weight="duotone" />
            {t(conversation.avatarUrl ? "avatar_replace" : "avatar_choose")}
          </Button>
          {conversation.avatarUrl ? (
            <Button
              disabled={isSaving}
              onClick={() => void save(null)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <TrashIcon aria-hidden="true" weight="duotone" />
              {t("avatar_remove")}
            </Button>
          ) : null}
        </div>
        <p
          aria-live="polite"
          className={
            error ? "text-destructive text-xs" : "text-muted-foreground text-xs"
          }
          id={errorId}
        >
          {error ?? t("avatar_desc", { size: MAX_MB })}
        </p>
      </div>
    </div>
  );
};
