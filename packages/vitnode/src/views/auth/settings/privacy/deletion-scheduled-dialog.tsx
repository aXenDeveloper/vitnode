import { EnvelopeSimpleOpenIcon, HouseIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { staggeredEnter } from "@/lib/motion";

import { DeletionCountdown } from "../../deletion-countdown";
import { DeletionDialogContent } from "./deletion-dialog-content";

const DAY_MS = 86_400_000;

export const DeletionScheduledDialog = ({
  onDone,
  scheduledAt,
}: {
  onDone: () => Promise<void>;
  scheduledAt: Date | null;
}) => {
  const t = useTranslations("core.auth.settings.privacy.delete");
  const format = useFormatter();
  const now = useNow();
  const [isLeaving, setIsLeaving] = React.useState(false);
  const daysLeft = scheduledAt
    ? Math.max(0, Math.round((scheduledAt.getTime() - now.getTime()) / DAY_MS))
    : 0;

  const leave = async () => {
    if (isLeaving) return;
    setIsLeaving(true);
    await onDone();
  };

  return (
    <MotionFeatures>
      <AlertDialog
        onOpenChange={open => {
          if (!open) void leave();
        }}
        open={!!scheduledAt}
      >
        <DeletionDialogContent
          description={t("done_desc")}
          footer={
            <Button
              isLoading={isLeaving}
              onClick={() => {
                void leave();
              }}
              size="sm"
              variant="link"
            >
              <HouseIcon aria-hidden weight="duotone" />
              {t("done_action")}
            </Button>
          }
          icon={
            <EnvelopeSimpleOpenIcon
              aria-hidden
              className="text-success size-10"
              weight="duotone"
            />
          }
          title={t("success")}
        >
          {scheduledAt && daysLeft > 0 ? (
            <DeletionCountdown
              caption={t.rich("deleted_on", {
                date: () => (
                  <time dateTime={scheduledAt.toISOString()}>
                    {format.dateTime(scheduledAt, { dateStyle: "long" })}
                  </time>
                ),
              })}
              days={daysLeft}
              enter={staggeredEnter(2)}
              label={t("grace_days", { count: daysLeft })}
            />
          ) : null}

          {daysLeft > 0 ? (
            <p className="text-muted-foreground text-center text-sm leading-relaxed text-pretty">
              {t("done_hint")}
            </p>
          ) : null}
        </DeletionDialogContent>
      </AlertDialog>
    </MotionFeatures>
  );
};
