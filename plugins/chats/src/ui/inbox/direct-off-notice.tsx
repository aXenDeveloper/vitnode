import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useTranslations } from "use-intl";

/** Over the list while the viewer has private messages turned off. */
export const DirectOffNotice = ({ onLeave }: { onLeave?: () => void }) => {
  const t = useTranslations("@vitnode/chats.inbox.direct_off");

  return (
    <Alert className="m-1.5 w-auto" variant="info">
      <AlertTitle>{t("title")}</AlertTitle>
      <AlertDescription>
        <p>{t("desc")}</p>
        <HrefLink
          className={buttonVariants({
            className: "mt-2 flex! w-fit no-underline!",
            size: "sm",
            variant: "outline",
          })}
          href="/chats/settings"
          onClick={onLeave}
        >
          {t("action")}
        </HrefLink>
      </AlertDescription>
    </Alert>
  );
};
