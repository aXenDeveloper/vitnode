import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { ArrowsClockwiseIcon } from "@/icons/arrows-clockwise";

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
        toast.error(t("admin.rebuildError"));

        return;
      }

      toast.success(t("admin.rebuildQueued"));
    });
  };

  return (
    <Button isLoading={isPending} onClick={rebuild}>
      <ArrowsClockwiseIcon />
      {t("admin.rebuild")}
    </Button>
  );
};
