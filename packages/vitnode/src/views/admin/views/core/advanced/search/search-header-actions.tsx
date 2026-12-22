import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import type { RebuildSearchIndex } from "./search-index-mutations";

export const SearchHeaderActions = ({
  onRebuild,
}: {
  onRebuild: RebuildSearchIndex;
}) => {
  const t = useTranslations("core.search");
  const [isPending, startTransition] = React.useTransition();

  const rebuild = () => {
    startTransition(async () => {
      const result = await onRebuild();

      if (result.error) {
        toast.error(t("admin.rebuildError"), {
          description: t("admin.rebuildErrorDesc"),
        });

        return;
      }

      toast.success(t("admin.rebuildQueued"), {
        description: t("admin.rebuildQueuedDesc"),
      });
    });
  };

  return (
    <Button isLoading={isPending} onClick={rebuild}>
      <ArrowsClockwiseIcon aria-hidden />
      {t("admin.rebuild")}
    </Button>
  );
};
