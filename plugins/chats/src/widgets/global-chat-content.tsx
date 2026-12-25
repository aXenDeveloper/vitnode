import {
  ArrowSquareInIcon,
  ChatsCircleIcon,
  SignInIcon,
} from "@phosphor-icons/react/ssr";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useTranslations } from "use-intl";

import { useViewerProfile } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { GlobalChat } from "@/ui/global/global-chat";
import { setPanelOpen } from "@/ui/global/open-state";

/** One line about the chat, with what the visitor can do about it. */
const Line = ({
  action,
  description,
  isInline,
  title,
}: {
  action?: React.ReactNode;
  description: string;
  isInline: boolean;
  title: string;
}) => (
  <div
    className={
      isInline
        ? "flex h-full flex-col items-center justify-center gap-4 p-6 text-center"
        : "flex flex-wrap items-center gap-x-4 gap-y-3 p-4"
    }
  >
    <ChatsCircleIcon
      aria-hidden="true"
      className="text-muted-foreground size-6 shrink-0"
      weight="duotone"
    />
    <div className={isInline ? "max-w-sm" : "min-w-0 flex-1 basis-48"}>
      <p className="text-sm font-semibold text-balance wrap-anywhere">
        {title}
      </p>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {description}
      </p>
    </div>
    {action}
  </div>
);

const GlobalChatContent = ({
  isInline,
  title: customTitle,
}: {
  isInline: boolean;
  title?: string;
}) => {
  const t = useTranslations("@vitnode/chats");
  const viewerId = useViewerId();
  const profile = useViewerProfile().data;
  const title = customTitle ?? t("widget.title");

  if (viewerId === null) {
    return (
      <Line
        action={
          <HrefLink
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href="/login"
          >
            <SignInIcon aria-hidden="true" weight="duotone" />
            {t("global.signed_out.sign_in")}
          </HrefLink>
        }
        description={t("global.signed_out.desc")}
        isInline={isInline}
        title={title}
      />
    );
  }
  if (isInline) return <GlobalChat surface="widget" title={title} />;

  const refusal =
    profile &&
    (profile.settings.globalEnabled
      ? profile.limits.canUse && profile.limits.canReadGlobal
        ? null
        : "not_allowed"
      : "off");
  if (refusal) {
    return (
      <Line
        description={t(`global.${refusal}.desc`)}
        isInline={false}
        title={t(`global.${refusal}.title`)}
      />
    );
  }

  return (
    <Line
      action={
        <Button
          disabled={!profile}
          onClick={() => {
            setPanelOpen(viewerId, true);
          }}
          size="sm"
        >
          <ArrowSquareInIcon aria-hidden="true" weight="duotone" />
          {t("widget.open")}
        </Button>
      }
      description={t("widget.open_desc")}
      isInline={false}
      title={title}
    />
  );
};

export default GlobalChatContent;
