import React from "react";
import { useTranslations } from "use-intl";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLastPresent } from "@/hooks/use-last-present";

import type { ActivityFilterOptions } from "./activity-query";

import { ActivityDetailPending } from "./activity-detail-pending";

const ActivityDetailContent = React.lazy(
  async () => await import("./activity-detail"),
);

/**
 * The detail Sheet of one entry. Open while `entryId` is set - the screen
 * keeps it in the URL, so a detail can be linked and survives a reload. The
 * body is lazy: the list never pays for it.
 */
export const ActivitySheet = ({
  entryId,
  onFilterActor,
  onOpenChange,
  plugins,
}: {
  entryId: null | number;
  onFilterActor?: (actor: { id: number; name: string }) => void;
  onOpenChange: (open: boolean) => void;
  plugins: ActivityFilterOptions["plugins"];
}) => {
  const t = useTranslations("core.activity_logs.detail");
  const shownId = useLastPresent(entryId);

  return (
    <Sheet onOpenChange={onOpenChange} open={entryId !== null}>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[min(42rem,calc(100%-1.5rem))]">
        <SheetHeader className="border-b">
          <SheetTitle className="text-balance">{t("title")}</SheetTitle>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {shownId === null ? null : (
            <React.Suspense fallback={<ActivityDetailPending />}>
              <ActivityDetailContent
                id={shownId}
                onFilterActor={onFilterActor}
                plugins={plugins}
              />
            </React.Suspense>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
