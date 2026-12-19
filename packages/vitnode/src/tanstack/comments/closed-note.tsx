import { LockIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { useContentCommentsContext } from "./root";

/**
 * A line telling a moderator that the record is closed and they comment under
 * it only because they may (`can_comment_closed`). Renders nothing while the
 * record is open or closed to the visitor. Render it inside a comments root.
 */
export const ContentCommentsClosedNote = ({
  className,
}: {
  className?: string;
}) => {
  const t = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  if (!comments.closed || comments.closedToViewer) return null;

  return (
    <p
      className={cn(
        "text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty",
        className,
      )}
    >
      <LockIcon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0"
        weight="duotone"
      />
      {t("closed.moderator")}
    </p>
  );
};
