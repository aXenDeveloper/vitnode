import type { ShareTargetProps } from "@vitnode/core/lib/plugin-slots";

import { ChatCircleTextIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { useTranslations } from "use-intl";

import { shareInChat } from "./share-store";

/** "Send in chat", in the share menu. */
const ShareTarget = ({ content, onShared, title, url }: ShareTargetProps) => {
  const t = useTranslations("@vitnode/chats.share");

  return (
    <Button
      className="w-full"
      onClick={() => {
        shareInChat({ content, title, url });
        onShared();
      }}
      variant="secondary"
    >
      <ChatCircleTextIcon aria-hidden="true" weight="duotone" />
      {t("action")}
    </Button>
  );
};

export default ShareTarget;
