import type { ContentTarget } from "@vitnode/api/content/target";

import { WarningIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { IssuedWarning } from "@/views/moderation/warnings/warnings-api";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { WarnDialogSkeleton } from "@/views/moderation/warnings/warn-dialog-frame";

import { RouteMessages } from "../i18n/route-messages";
import { REPORT_NAMESPACES } from "./namespaces";

const WarnDialogContent = React.lazy(
  async () => await import("@/views/moderation/warnings/warn-dialog-content"),
);

export interface WarnDialogProps {
  /**
   * The content the warning is for. The server resolves its authors and
   * moderation scope itself and refuses the warning unless `userId` is one of
   * the authors and the moderator has `can_warn` there. Leave it out for a
   * direct warning, which needs the core `warnings` `can_warn` permission.
   */
  content?: ContentTarget | null;
  /** Called with the server's result once the warning is issued. */
  onIssued?: (result: IssuedWarning) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** The report the warning answers, for the ModCP report screen. */
  reportId?: null | number;
  userId: number;
}

const WarnDialogInner = ({ onOpenChange, open, ...props }: WarnDialogProps) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="flex flex-col sm:max-w-4xl" framed>
      <React.Suspense
        fallback={
          <WarnDialogSkeleton
            withAlert={!!props.content || props.reportId != null}
          />
        }
      >
        <WarnDialogContent
          {...props}
          onClose={() => {
            onOpenChange(false);
          }}
        />
      </React.Suspense>
    </DialogContent>
  </Dialog>
);

/**
 * The warn dialog on its own, for a menu item or any trigger you already
 * have. The form loads lazily on first open.
 *
 * @example
 * ```tsx
 * import { WarnDialog } from "@vitnode/core/tanstack/moderation";
 *
 * <WarnDialog
 *   content={target}
 *   onOpenChange={setOpen}
 *   open={open}
 *   userId={comment.author.id}
 * />;
 * ```
 */
export const WarnDialog = (props: WarnDialogProps) => (
  <React.Suspense fallback={null}>
    <RouteMessages namespaces={REPORT_NAMESPACES}>
      <WarnDialogInner {...props} />
    </RouteMessages>
  </React.Suspense>
);

export interface WarnAuthorButtonProps extends Omit<
  WarnDialogProps,
  "onOpenChange" | "open"
> {
  className?: string;
  /** The id of the element naming the author, read after the button's label. */
  describedBy?: string;
}

/**
 * A **Warn author** button that opens {@link WarnDialog}. Render it only when
 * the server allowed it - for a content type, when the permissions route
 * answers `canWarn` - and the API checks everything again anyway.
 *
 * @example
 * ```tsx
 * import { contentTarget } from "@vitnode/core/content";
 * import { WarnAuthorButton } from "@vitnode/core/tanstack/moderation";
 *
 * {permissions.canWarn ? (
 *   <WarnAuthorButton
 *     content={contentTarget(manifest.id, topicContentType, topic.id)}
 *     userId={topic.author.id}
 *   />
 * ) : null}
 * ```
 */
export const WarnAuthorButton = ({
  className,
  describedBy,
  ...props
}: WarnAuthorButtonProps) => {
  const [open, setOpen] = React.useState(false);

  return (
    <React.Suspense
      fallback={<Skeleton aria-hidden className="h-9 w-32 rounded-md" />}
    >
      <RouteMessages namespaces={REPORT_NAMESPACES}>
        <WarnAuthorButtonLabel
          className={className}
          describedBy={describedBy}
          onClick={() => {
            setOpen(true);
          }}
        />
        <WarnDialogInner {...props} onOpenChange={setOpen} open={open} />
      </RouteMessages>
    </React.Suspense>
  );
};

const WarnAuthorButtonLabel = ({
  className,
  describedBy,
  onClick,
}: {
  className?: string;
  describedBy?: string;
  onClick: () => void;
}) => {
  const t = useTranslations("core.moderation.warn");

  return (
    <Button
      aria-describedby={describedBy}
      className={className}
      onClick={onClick}
      variant="outline"
    >
      <WarningIcon aria-hidden="true" weight="duotone" />
      {t("button")}
    </Button>
  );
};
