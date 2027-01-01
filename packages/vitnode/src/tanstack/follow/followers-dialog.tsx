import React from "react";
import { useTranslations } from "use-intl";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import type { FollowersListProps } from "./followers-pending";

import { FollowersPending, followListMessages } from "./followers-pending";

const FollowersBody = React.lazy(async () => await import("./followers-body"));

/**
 * Who follows one record or member (or whom a member follows): a virtualized
 * list that pages in as it scrolls. The list's code loads on first open, under
 * a skeleton, and it only queries while open.
 */
export const FollowersDialog = ({
  onOpenChange,
  ...props
}: FollowersListProps & { onOpenChange: (open: boolean) => void }) => {
  const t = useTranslations(
    followListMessages(props.messages ?? "core.follow", props.list),
  );

  return (
    <Dialog onOpenChange={onOpenChange} open={props.open}>
      <DialogContent className="overflow-hidden sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="tabular-nums">
            {t("desc", { count: props.followerCount })}
          </DialogDescription>
        </DialogHeader>
        <React.Suspense
          fallback={<FollowersPending followerCount={props.followerCount} />}
        >
          <FollowersBody {...props} />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
