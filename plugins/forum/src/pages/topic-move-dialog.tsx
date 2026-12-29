import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import { lazy, Suspense } from "react";
import { useTranslations } from "use-intl";

import type { MoveTarget } from "./topic-move-form";

const TopicMoveForm = lazy(async () => await import("./topic-move-form"));

/**
 * Move one topic or a selection. Bulk moves require an explicit destination
 * because the selection can span forums. The API checks each destination.
 */
export const TopicMoveDialog = ({
  onOpenChange,
  open,
  ...target
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title?: string;
} & MoveTarget) => {
  const t = useTranslations("@vitnode/forum.topics.move");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-balance">
            {target.bulk
              ? t("bulk_title", { count: target.bulk.count })
              : t("title")}
          </DialogTitle>
          <DialogDescription className="text-pretty">
            {target.bulk
              ? t("bulk_desc", { count: target.bulk.count })
              : t.rich("desc", {
                  title: () => (
                    <span className="text-foreground font-semibold">
                      {target.title}
                    </span>
                  ),
                })}
          </DialogDescription>
        </DialogHeader>
        <Suspense fallback={<FormFieldsPendingSkeleton rows={1} />}>
          <TopicMoveForm
            onMoved={() => {
              onOpenChange(false);
            }}
            {...target}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
};
