import type { ContentId } from "@vitnode/api/content/ids";

import { EyeIcon, EyeSlashIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import {
  BulkActionsDataTable,
  SelectionProviderDataTable,
  useDataTableSelection,
} from "@/components/table/selection";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { ContentCommentNode } from "./thread";
import type {
  ContentCommentsBulkAction,
  ContentCommentsBulkResult,
  ContentCommentsController,
} from "./use-content-comments";

import { LazyHideForm, loadHideForm } from "./item";
import { useContentCommentErrorText, useContentCommentsContext } from "./root";

/** Whether the server lets the visitor run `action` on `node`. */
const commentActionApplies = (
  comments: ContentCommentsController,
  node: ContentCommentNode<unknown>,
  action: ContentCommentsBulkAction,
): boolean => {
  if (!node.record || node.removed) return false;
  const permissions = comments.permissionsOf(node.id);

  switch (action) {
    case "delete":
      return comments.features.delete && permissions.canDelete;
    case "hide":
      return comments.features.hide && permissions.canHide && !node.hidden;
    case "unhide":
      return comments.features.hide && permissions.canHide && node.hidden;
  }
};

const BULK_ACTIONS = [
  "hide",
  "unhide",
  "delete",
] as const satisfies readonly ContentCommentsBulkAction[];

const isSelectable = (
  comments: ContentCommentsController,
  node: ContentCommentNode<unknown>,
) => BULK_ACTIONS.some(action => commentActionApplies(comments, node, action));

/** The loaded comments the visitor may hide, show again or delete. */
const useSelectableIds = (): ContentId[] => {
  const { comments } = useContentCommentsContext();

  return comments.items.flatMap(node =>
    isSelectable(comments, node) ? [node.id] : [],
  );
};

/**
 * Selection of the default comments section: checkboxes on the comments the
 * visitor may moderate, and a floating bar with what applies to the selected
 * ones once something is selected.
 */
export const ContentCommentsSelection = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const selectable = useSelectableIds();

  return (
    <SelectionProviderDataTable rowIds={selectable}>
      {children}
      {selectable.length > 0 ? (
        <BulkActionsDataTable actions={<BulkActions />} />
      ) : null}
    </SelectionProviderDataTable>
  );
};

/** Whether `node` is selected, for its highlight. */
export const useIsCommentSelected = (node: ContentCommentNode<unknown>) =>
  useDataTableSelection().isSelected(node.id);

/** One comment's checkbox, on a comment the visitor may moderate. */
export const ContentCommentSelectCheckbox = ({
  name,
  node,
}: {
  /** The author's name, for the checkbox's label. */
  name: string;
  node: ContentCommentNode<unknown>;
}) => {
  const t = useTranslations("core.comments.bulk");
  const { comments } = useContentCommentsContext();
  const { isSelected, toggle } = useDataTableSelection();
  if (!isSelectable(comments, node)) return null;

  return (
    <Checkbox
      aria-label={t("select", { name })}
      checked={isSelected(node.id)}
      onCheckedChange={() => {
        toggle(node.id);
      }}
    />
  );
};

/**
 * **Select all** over the loaded comments the visitor may moderate, pushed to
 * the end of its row. Renders nothing when there are none.
 */
export const ContentCommentsSelectToolbar = () => {
  const t = useTranslations("core.comments.bulk");
  const selectable = useSelectableIds();
  const { allSelected, someSelected, toggleAll } = useDataTableSelection();
  if (selectable.length === 0) return null;

  return (
    <label className="ms-auto flex items-center gap-2 text-sm leading-relaxed">
      <Checkbox
        checked={allSelected}
        indeterminate={someSelected}
        onCheckedChange={checked => {
          toggleAll(checked);
        }}
      />
      {t("select_all")}
    </label>
  );
};

/**
 * The buttons of the floating bar: Hide, Unhide and Delete, each counting the
 * selected comments it applies to. A button stays (disabled) while it applies
 * to none, so a prompt it opened survives the thread refreshing under it.
 */
const BulkActions = () => {
  const t = useTranslations("core.comments.bulk");
  const tErrors = useTranslations("core.comments.errors");
  const tComments = useTranslations("core.comments");
  const { comments } = useContentCommentsContext();
  const { deselect, selected } = useDataTableSelection();
  const errorText = useContentCommentErrorText();
  const [running, setRunning] =
    React.useState<ContentCommentsBulkAction | null>(null);
  const [isHideOpen, setIsHideOpen] = React.useState(false);
  const [hideCount, setHideCount] = React.useState(0);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);
  const [deleteCount, setDeleteCount] = React.useState(0);

  const byId = new Map(comments.items.map(node => [node.id, node]));
  const targetsOf = (action: ContentCommentsBulkAction): ContentId[] =>
    selected.flatMap(id => {
      const node = byId.get(id);

      return node && commentActionApplies(comments, node, action)
        ? [node.id]
        : [];
    });
  const counts = {
    delete: targetsOf("delete").length,
    hide: targetsOf("hide").length,
    unhide: targetsOf("unhide").length,
  };
  // Which buttons the bar has at all: the visitor may do it to some loaded comment.
  const offers = (actions: readonly ContentCommentsBulkAction[]) =>
    comments.items.some(node =>
      actions.some(action => commentActionApplies(comments, node, action)),
    );
  const canHide = offers(["hide", "unhide"]);
  const canDelete = offers(["delete"]);

  const report = (
    action: ContentCommentsBulkAction,
    { failed, succeeded }: ContentCommentsBulkResult<ContentId>,
  ) => {
    if (succeeded.length > 0) {
      toast.success(t(`${action}.success`, { count: succeeded.length }), {
        description: t(`${action}.success_desc`, { count: succeeded.length }),
      });
    }
    const first = failed.at(0);
    if (first) {
      toast.error(tErrors("title"), {
        description: `${t("failed", { count: failed.length })} ${errorText(first.status)}`,
      });
    }
  };

  const run = async (
    action: ContentCommentsBulkAction,
    reason: null | string = null,
  ) => {
    setRunning(action);
    try {
      const result = await comments.bulk(action, targetsOf(action), {
        reason,
      });
      report(action, result);

      return result;
    } finally {
      setRunning(null);
    }
  };

  const isBusy = running !== null || comments.busy !== null;

  return (
    <>
      {canHide ? (
        <>
          <Popover
            onOpenChange={open => {
              if (open) setHideCount(counts.hide);
              setIsHideOpen(open);
            }}
            open={isHideOpen}
          >
            <PopoverTrigger
              onFocus={() => void loadHideForm()}
              onPointerEnter={() => void loadHideForm()}
              render={
                <Button
                  disabled={
                    (isBusy && running !== "hide") ||
                    (counts.hide === 0 && !isHideOpen)
                  }
                  isLoading={running === "hide"}
                  size="sm"
                  variant="ghost"
                />
              }
            >
              <EyeSlashIcon aria-hidden="true" weight="duotone" />
              <span className="max-sm:sr-only">
                {tComments("visibility.hide.action")}
              </span>
              <SlidingNumber
                className="text-muted-foreground"
                value={counts.hide}
              />
            </PopoverTrigger>
            <PopoverContent
              align="center"
              className="w-80 max-w-[calc(100vw-2rem)] gap-3 p-3"
              side="top"
            >
              <PopoverTitle className="px-1">
                {t("hide.prompt_title", { count: hideCount })}
              </PopoverTitle>
              <LazyHideForm
                description={t("hide.prompt_desc", { count: hideCount })}
                onCancel={() => {
                  setIsHideOpen(false);
                }}
                onHide={async reason => {
                  const result = await run("hide", reason);
                  setIsHideOpen(false);
                  deselect(result.succeeded);
                }}
              />
            </PopoverContent>
          </Popover>
          <Button
            disabled={(isBusy && running !== "unhide") || counts.unhide === 0}
            isLoading={running === "unhide"}
            onClick={async () => {
              const result = await run("unhide");
              deselect(result.succeeded);
            }}
            size="sm"
            variant="ghost"
          >
            <EyeIcon aria-hidden="true" weight="duotone" />
            <span className="max-sm:sr-only">
              {tComments("visibility.unhide.action")}
            </span>
            <SlidingNumber
              className="text-muted-foreground"
              value={counts.unhide}
            />
          </Button>
        </>
      ) : null}

      {canDelete ? (
        <>
          <Button
            disabled={isBusy || counts.delete === 0}
            isLoading={running === "delete"}
            onClick={() => {
              setDeleteCount(counts.delete);
              setIsDeleteOpen(true);
            }}
            size="sm"
            variant="destructive"
          >
            <TrashIcon aria-hidden="true" weight="duotone" />
            <span className="max-sm:sr-only">{tComments("delete.action")}</span>
            <SlidingNumber value={counts.delete} />
          </Button>
          <ConfirmActionAlertDialog
            description={t("delete.desc", { count: deleteCount })}
            icon={<TrashIcon aria-hidden weight="duotone" />}
            onOpenChange={setIsDeleteOpen}
            onSubmit={async ({ onClose }) => {
              const result = await run("delete");
              deselect(result.succeeded);
              onClose();
            }}
            open={isDeleteOpen}
            textSubmit={
              <>
                <TrashIcon aria-hidden="true" weight="duotone" />
                {t("delete.confirm", { count: deleteCount })}
              </>
            }
            title={t("delete.title", { count: deleteCount })}
          />
        </>
      ) : null}
    </>
  );
};
