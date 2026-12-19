import type { ContentTrashImpactResponse } from "@vitnode/api/content";

import {
  ArrowClockwiseIcon,
  FilesIcon,
  FireIcon,
  TreeViewIcon,
  WarningOctagonIcon,
} from "@phosphor-icons/react/ssr";
import { useQueries } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { useAdminIdentity } from "@/tanstack/admin/identity";

import type { AdminContentTrashRow } from "./trash-query";

import { adminContentTrashImpactQueryOptions } from "./trash-query";

interface PurgeImpactTotals {
  descendants: number;
  orphaned: number;
  retainedFiles: number;
  /** Descendants that are in the bin on their own. */
  trashed: number;
}

const totalsOf = (
  impacts: readonly ContentTrashImpactResponse[],
): PurgeImpactTotals =>
  impacts.reduce<PurgeImpactTotals>(
    (sum, impact) => ({
      descendants: sum.descendants + impact.descendantCount,
      orphaned: sum.orphaned + impact.orphanedReplies,
      retainedFiles: sum.retainedFiles + impact.retainedFiles,
      trashed:
        sum.trashed +
        impact.dependents.reduce((all, item) => all + item.trashed, 0),
    }),
    { descendants: 0, orphaned: 0, retainedFiles: 0, trashed: 0 },
  );

/**
 * The irreversible confirmation of a purge. It loads the real impact of every
 * entry first - what is deleted with it, what moves, which files stay - and
 * keeps the confirm button disabled until that impact is on screen and the
 * admin has ticked that they understand. The counts shown are the counts the
 * server checks the purge against. Mount it only while open, so the tick
 * never survives into the next confirmation.
 */
export const ContentTrashPurgeDialog = ({
  finalFocus,
  onOpenChange,
  onPurge,
  open,
  rows,
}: {
  finalFocus?: React.ComponentProps<typeof AlertDialogContent>["finalFocus"];
  onOpenChange: (open: boolean) => void;
  onPurge: (
    items: { expectedDescendants: number; id: number }[],
  ) => Promise<boolean>;
  open: boolean;
  rows: readonly AdminContentTrashRow[];
}) => {
  const t = useTranslations("admin.content_trash.purge");
  const adminUserId = useAdminIdentity();
  const [acknowledged, setAcknowledged] = React.useState(false);
  const acknowledgeId = React.useId();
  const [isPurging, setIsPurging] = React.useState(false);
  const impacts = useQueries({
    queries: rows.map(row => ({
      ...adminContentTrashImpactQueryOptions({ adminUserId, id: row.id }),
      enabled: open,
    })),
  });
  const isPending = impacts.some(query => query.isPending);
  const failed = impacts.filter(query => query.isError);
  const loaded = impacts.every(query => query.data !== undefined);
  const totals = totalsOf(
    impacts
      .map(query => query.data)
      .filter((data): data is ContentTrashImpactResponse => data !== undefined),
  );
  const single = rows.length === 1 ? rows[0] : undefined;

  const submit = async () => {
    setIsPurging(true);
    try {
      const done = await onPurge(
        rows.map((row, index) => ({
          expectedDescendants: impacts[index]?.data?.descendantCount ?? 0,
          id: row.id,
        })),
      );
      if (done) onOpenChange(false);
    } finally {
      setIsPurging(false);
    }
  };

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent
        finalFocus={finalFocus}
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPurging} variant="link">
              {t("cancel")}
            </AlertDialogCancel>
            <Button
              disabled={!loaded || !acknowledged}
              isLoading={isPurging}
              onClick={() => void submit()}
              variant="destructive"
            >
              <FireIcon aria-hidden weight="duotone" />
              {t("confirm", { count: rows.length })}
            </Button>
          </AlertDialogFooter>
        }
      >
        <AlertDialogHeader>
          <AlertDialogMedia aria-hidden className="text-destructive">
            <WarningOctagonIcon aria-hidden weight="duotone" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {single
              ? t("title_one", { title: single.title || t("untitled") })
              : t("title_many", { count: rows.length })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("desc")}</AlertDialogDescription>
        </AlertDialogHeader>

        <div
          aria-busy={isPending}
          className="flex flex-col gap-3 text-start text-sm leading-relaxed"
        >
          <div className="bg-destructive/10 text-foreground flex items-start gap-3 rounded-lg p-3">
            <TreeViewIcon
              aria-hidden
              className="text-destructive mt-0.5 size-5 shrink-0"
              weight="duotone"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium">
                {isPending ? (
                  <Skeleton className="h-5 w-48" />
                ) : (
                  t.rich("descendants", {
                    count: totals.descendants,
                    number: () => (
                      <SlidingNumber
                        className="font-semibold tabular-nums"
                        value={totals.descendants}
                      />
                    ),
                  })
                )}
              </span>
              {isPending ? (
                <Skeleton className="h-4 w-64" />
              ) : (
                <span className="text-muted-foreground">
                  {totals.trashed > 0
                    ? t("descendants_trashed", { count: totals.trashed })
                    : totals.orphaned > 0
                      ? t("orphaned", { count: totals.orphaned })
                      : t("descendants_none_trashed")}
                </span>
              )}
            </div>
          </div>

          <div className="bg-muted flex items-start gap-3 rounded-lg p-3">
            <FilesIcon
              aria-hidden
              className="text-muted-foreground mt-0.5 size-5 shrink-0"
              weight="duotone"
            />
            <span className="text-muted-foreground">
              {isPending ? (
                <Skeleton className="h-4 w-64" />
              ) : (
                t("files", { count: totals.retainedFiles })
              )}
            </span>
          </div>

          {failed.length > 0 ? (
            <div
              className="text-destructive flex items-center justify-between gap-3"
              role="alert"
            >
              <span>{t("impact_error")}</span>
              <Button
                onClick={() => {
                  for (const query of failed) void query.refetch();
                }}
                size="sm"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden weight="duotone" />
                {t("retry")}
              </Button>
            </div>
          ) : null}

          <div className="flex items-start gap-3">
            <Checkbox
              checked={acknowledged}
              disabled={!loaded}
              id={acknowledgeId}
              onCheckedChange={checked => {
                setAcknowledged(checked);
              }}
            />
            <label className="cursor-pointer" htmlFor={acknowledgeId}>
              {t("acknowledge")}
            </label>
          </div>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
};
