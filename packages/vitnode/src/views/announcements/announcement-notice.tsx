import type { AnnouncementTone } from "@vitnode/api/lib/announcements/const";

import { ArrowRightIcon, XIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";

import type { AlertVariant } from "@/components/ui/alert";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const VARIANT: Record<AnnouncementTone, AlertVariant> = {
  critical: "destructive",
  info: "info",
  success: "success",
  warning: "warning",
};

export interface AnnouncementNoticeProps {
  body: string;
  cta: null | { href: string; label: string };
  /** The dismiss button's accessible name; no button when `onDismiss` is unset. */
  dismissLabel: string;
  onDismiss?: () => void;
  /** Shows where the close control will be without making it a control - for editor previews. */
  previewDismiss?: boolean;
  /** The region's accessible name, e.g. "Announcement". */
  regionLabel: string;
  title: string;
  tone: AnnouncementTone;
}

/**
 * One announcement as readers see it: a labelled region, not a live alert, so
 * a screen reader announces it once with the page rather than on every
 * render. The call to action is an internal link; the copy is plain text.
 */
export const AnnouncementNotice = ({
  body,
  cta,
  dismissLabel,
  onDismiss,
  previewDismiss = false,
  ref,
  regionLabel,
  title,
  tone,
}: AnnouncementNoticeProps & { ref?: React.Ref<HTMLDivElement> }) => {
  const titleId = React.useId();

  return (
    <Alert
      aria-labelledby={titleId}
      aria-roledescription={regionLabel}
      className="items-start"
      ref={ref}
      role="region"
      tabIndex={-1}
      variant={VARIANT[tone]}
    >
      <div className="@container w-full">
        <div className="flex flex-col gap-2 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            <AlertTitle className="text-pretty" id={titleId}>
              {title}
            </AlertTitle>
            {body ? (
              <AlertDescription className="text-pretty">
                {body}
              </AlertDescription>
            ) : null}
          </div>
          {cta || onDismiss || previewDismiss ? (
            <div className="flex shrink-0 items-center gap-2">
              {cta ? (
                <Button
                  nativeButton={false}
                  render={<Link to={cta.href} />}
                  size="sm"
                  variant="outline"
                >
                  <ArrowRightIcon aria-hidden="true" weight="duotone" />
                  {cta.label}
                </Button>
              ) : null}
              {onDismiss ? (
                <Button
                  aria-label={dismissLabel}
                  onClick={onDismiss}
                  size="icon-sm"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" weight="duotone" />
                </Button>
              ) : previewDismiss ? (
                <span
                  aria-hidden="true"
                  className="text-muted-foreground flex size-8 items-center justify-center"
                >
                  <XIcon weight="duotone" />
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Alert>
  );
};
