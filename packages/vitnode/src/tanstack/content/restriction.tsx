import {
  HourglassMediumIcon,
  LockSimpleIcon,
  ProhibitIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useFormatter, useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { useSessionQuery } from "../auth/session-query";

/**
 * What keeps the signed-in member from posting as usual, or `null`:
 * `posting_restriction` refuses new content, replies and edits of their own,
 * `content_approval` sends them to review. From their session, so it follows a
 * change with the next session read; the API decides every write itself.
 */
export const useContentRestriction = () =>
  useSessionQuery().data?.restriction ?? null;

const useIsSiteReadOnly = (): boolean =>
  useSessionQuery().data?.readOnly === true;

/**
 * Whether the member may not post now. See {@link useContentRestriction}. Stays
 * `false` on a read-only site: visitors try its forms, and the API refuses what
 * they send.
 */
export const useIsPostingRestricted = (): boolean =>
  useContentRestriction()?.type === "posting_restriction";

/**
 * Tells a restricted member what happens to what they are about to write, and
 * until when, and anyone but an admin that the site is read-only. Renders
 * nothing for anyone else. Put it above a form that creates
 * or edits a member's own content, and leave the form's text alone. Needs
 * `core.global`.
 */
export const ContentRestrictionNotice = ({
  className,
}: {
  className?: string;
}) => {
  const t = useTranslations("core.global.content_restriction");
  const tReadOnly = useTranslations("core.global.read_only");
  const format = useFormatter();
  const isReadOnly = useIsSiteReadOnly();
  const restriction = useContentRestriction();
  if (isReadOnly) {
    return (
      <Alert
        className={className}
        icon={<LockSimpleIcon aria-hidden weight="duotone" />}
        role="status"
        variant="info"
      >
        <AlertTitle>{tReadOnly("title")}</AlertTitle>
        <AlertDescription>{tReadOnly("desc")}</AlertDescription>
      </Alert>
    );
  }
  if (!restriction) return null;

  const { endsAt, type } = restriction;
  const Icon =
    type === "posting_restriction" ? ProhibitIcon : HourglassMediumIcon;

  return (
    <Alert
      className={className}
      icon={<Icon aria-hidden weight="duotone" />}
      role="status"
      variant={type === "posting_restriction" ? "warning" : "info"}
    >
      <AlertTitle>{t(`${type}.title`)}</AlertTitle>
      <AlertDescription>
        <p>
          {endsAt
            ? t(`${type}.until`, {
                date: format.dateTime(new Date(endsAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })
            : t(`${type}.indefinite`)}{" "}
          <Link
            className="text-foreground font-medium whitespace-nowrap underline-offset-4 hover:underline"
            to="/settings/standing"
          >
            {t("status")}
          </Link>
        </p>
      </AlertDescription>
    </Alert>
  );
};
