import { ArrowCounterClockwiseIcon, FireIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { useDataTableSelection } from "@/components/table/selection";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { ContentTrashMutation } from "./trash-mutations";
import type { AdminContentTrashRow } from "./trash-query";

import { ContentTrashPurgeDialog } from "./purge-dialog";
import { ContentTrashPriorState, useContentTrashOutcome } from "./trash-labels";
import {
  purgeContentTrashInBrowser,
  restoreContentTrashInBrowser,
  summarizeContentTrashResults,
} from "./trash-mutations";
import { adminContentTrashQueryRoot } from "./trash-query";

/** How the bin's actions reach the API: the AdminCP's routes, or the ModCP's. */
export interface ContentTrashTransport {
  purge?: (
    items: { expectedDescendants: number; id: number }[],
  ) => Promise<ContentTrashMutation>;
  /** The cache root a restore or purge invalidates. */
  queryRoot: readonly unknown[];
  restore: (ids: number[]) => Promise<ContentTrashMutation>;
}

/** The AdminCP bin's transport, keyed by the signed-in admin. */
export const adminContentTrashTransport = (
  adminUserId: AdminIdentity,
): ContentTrashTransport => ({
  purge: purgeContentTrashInBrowser,
  queryRoot: adminContentTrashQueryRoot(adminUserId),
  restore: restoreContentTrashInBrowser,
});

/**
 * Restore and purge with their toasts: one success line for what went
 * through, one error line per refusal reason, then a refetch of the bin.
 * Returns whether anything went through.
 */
export const useContentTrashActions = (transport: ContentTrashTransport) => {
  const t = useTranslations("admin.content_trash");
  const tErrors = useTranslations("core.global.errors");
  const outcome = useContentTrashOutcome();
  const queryClient = useQueryClient();

  const settle = async (
    action: "purge" | "restore",
    result: ContentTrashMutation,
    titles: string,
  ): Promise<boolean> => {
    if (result.error) {
      toast.error(tErrors("title"), {
        description: t(
          result.error.status === 403 ? "codes.forbidden" : "codes.unknown",
          { count: 1 },
        ),
      });

      return false;
    }
    const { done } = summarizeContentTrashResults(result.results);
    if (done > 0) {
      toast.success(t(`${action}.success`, { count: done }), {
        description: titles,
      });
    }
    if (done < result.results.length) {
      toast.error(
        t(`${action}.refused`, { count: result.results.length - done }),
        {
          description: outcome(result.results),
        },
      );
    }
    await queryClient.invalidateQueries({ queryKey: transport.queryRoot });

    return done > 0;
  };

  return {
    purge: async (
      items: { expectedDescendants: number; id: number }[],
      titles: string,
    ): Promise<boolean> =>
      transport.purge
        ? await settle("purge", await transport.purge(items), titles)
        : false,
    restore: async (ids: number[], titles: string): Promise<boolean> =>
      await settle("restore", await transport.restore(ids), titles),
  };
};

const titlesOf = (rows: readonly AdminContentTrashRow[]): string =>
  rows
    .slice(0, 3)
    .map(row => row.title)
    .filter(Boolean)
    .join(", ");

/** Restore and purge for one row, each behind its own confirmation. */
export const ContentTrashRowActions = ({
  canPurge,
  canRestore,
  row,
  transport,
  typeLabel,
}: {
  canPurge: boolean;
  canRestore: boolean;
  row: AdminContentTrashRow;
  transport: ContentTrashTransport;
  typeLabel: string;
}) => {
  const t = useTranslations("admin.content_trash");
  const { purge, restore } = useContentTrashActions(transport);
  const [purging, setPurging] = React.useState(false);
  const purgeTrigger = React.useRef<HTMLButtonElement>(null);
  const blocked = !row.installed || row.purging;

  return (
    <div className="flex items-center justify-end gap-1">
      {canRestore ? (
        <ConfirmActionAlertDialog
          description={
            <span className="flex flex-col items-center gap-3">
              <span>
                {t.rich("restore.desc", {
                  title: () => (
                    <span className="text-foreground font-bold">
                      {row.title || t("purge.untitled")}
                    </span>
                  ),
                  type: typeLabel,
                })}
              </span>
              <span className="flex flex-col items-center gap-1">
                <span className="text-foreground text-xs font-medium">
                  {t("restore.comes_back_as")}
                </span>
                <ContentTrashPriorState state={row.priorState} />
              </span>
            </span>
          }
          icon={<ArrowCounterClockwiseIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            if (await restore([row.id], row.title)) onClose();
          }}
          submitVariant="default"
          textSubmit={t("restore.confirm")}
          title={t("restore.title", { type: typeLabel.toLocaleLowerCase() })}
        >
          <Button
            disabled={blocked || row.parent?.trashed === true}
            size="sm"
            variant="outline"
          >
            <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
            {t("restore.action")}
          </Button>
        </ConfirmActionAlertDialog>
      ) : null}

      {canPurge && transport.purge ? (
        <>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={t("purge.action")}
                  disabled={blocked}
                  onClick={() => {
                    setPurging(true);
                  }}
                  ref={purgeTrigger}
                  size="icon"
                  variant="destructive"
                />
              }
            >
              <FireIcon aria-hidden weight="duotone" />
            </TooltipTrigger>
            <TooltipContent>{t("purge.action")}</TooltipContent>
          </Tooltip>
          {purging ? (
            <ContentTrashPurgeDialog
              finalFocus={purgeTrigger}
              onOpenChange={setPurging}
              onPurge={async items => await purge(items, row.title)}
              open={purging}
              rows={[row]}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
};

/** Restore and purge for the selected rows of this page. */
export const ContentTrashBulkActions = ({
  canPurge,
  canRestore,
  rows,
  transport,
}: {
  canPurge: boolean;
  canRestore: boolean;
  rows: readonly AdminContentTrashRow[];
  transport: ContentTrashTransport;
}) => {
  const t = useTranslations("admin.content_trash");
  const { clear, selected } = useDataTableSelection();
  const { purge, restore } = useContentTrashActions(transport);
  const [purging, setPurging] = React.useState(false);
  const purgeTrigger = React.useRef<HTMLButtonElement>(null);
  const picked = rows.filter(
    row => selected.includes(row.id) && row.installed && !row.purging,
  );
  const restorable = picked.filter(row => row.parent?.trashed !== true);

  return (
    <>
      {canRestore ? (
        <ConfirmActionAlertDialog
          description={t("bulk.restore_desc", { count: restorable.length })}
          icon={<ArrowCounterClockwiseIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            if (
              await restore(
                restorable.map(row => row.id),
                titlesOf(restorable),
              )
            ) {
              clear();
              onClose();
            }
          }}
          submitVariant="default"
          textSubmit={t("restore.confirm")}
          title={t("bulk.restore_title", { count: restorable.length })}
        >
          <Button disabled={restorable.length === 0} size="sm" variant="ghost">
            <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
            <span className="max-sm:sr-only">{t("restore.action")}</span>
          </Button>
        </ConfirmActionAlertDialog>
      ) : null}

      {canPurge && transport.purge ? (
        <>
          <Button
            disabled={picked.length === 0}
            onClick={() => {
              setPurging(true);
            }}
            ref={purgeTrigger}
            size="sm"
            variant="destructive"
          >
            <FireIcon aria-hidden weight="duotone" />
            <span className="max-sm:sr-only">{t("purge.action")}</span>
          </Button>
          {purging ? (
            <ContentTrashPurgeDialog
              finalFocus={purgeTrigger}
              onOpenChange={setPurging}
              onPurge={async items => {
                const done = await purge(items, titlesOf(picked));
                if (done) clear();

                return done;
              }}
              open={purging}
              rows={picked}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
};
