import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { RebuildSearchIndex } from "./search-index-mutations";

export const ReindexCollectionAction = ({
  itemType,
  label,
  onRebuild,
}: {
  itemType: string;
  label: string;
  onRebuild: RebuildSearchIndex;
}) => {
  const t = useTranslations("core.search");
  const [isPending, startTransition] = React.useTransition();

  const onClick = () => {
    startTransition(async () => {
      const result = await onRebuild(itemType);

      if (result.error) {
        toast.error(t("admin.rebuildError"), {
          description: t("admin.rebuildErrorDesc"),
        });

        return;
      }

      toast.success(t("admin.reindexQueued", { collection: label }), {
        description: t("admin.rebuildQueuedDesc"),
      });
    });
  };

  return (
    <Button
      className="text-muted-foreground hover:text-foreground"
      disabled={isPending}
      onClick={onClick}
      size="sm"
      variant="ghost"
    >
      <ArrowsClockwiseIcon
        aria-hidden
        className={cn(isPending && "motion-safe:animate-spin")}
      />
      {t("admin.reindex")}
    </Button>
  );
};
