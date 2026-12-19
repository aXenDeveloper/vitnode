import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import {
  CalendarDotsIcon,
  ClockCounterClockwiseIcon,
  CopySimpleIcon,
  DotsThreeIcon,
  EyeIcon,
  FileIcon,
  FolderOpenIcon,
  LinkIcon,
  LockIcon,
  PaperPlaneTiltIcon,
  PencilIcon,
  PulseIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  contentVisibilityTransition,
  isContentHidden,
} from "@vitnode/api/content/visibility";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { RegisteredFrontendContentType } from "@/content/index";
import type {
  ContentEditorialActionId,
  ContentRowActionId,
} from "@/views/admin/views/content/actions/row-actions-model";
import type { ContentItem } from "@/views/admin/views/content/form/item-query";
import type { ContentRowData } from "@/views/admin/views/content/table/cells";
import type { ContentRowMutationResult } from "@/views/admin/views/content/table/list-mutations";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ActionSwapIcon } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  TooltipGroup,
  TooltipGroupTrigger,
  TooltipProvider,
} from "@/components/ui/tooltip";
import {
  CONTENT_PERMISSIONS,
  contentEditHref,
  contentPublicationTransition,
} from "@/content/index";
import { ContentAccessDialog } from "@/views/admin/views/access/access-dialog";
import { ContentDuplicateDialog } from "@/views/admin/views/content/actions/duplicate-dialog";
import { ContentMoveDialog } from "@/views/admin/views/content/actions/move-dialog";
import {
  CONTENT_EDITORIAL_ACTION_IDS,
  CONTENT_LIST_ACTION_IDS,
  contentRowActionIds,
  contentRowActionLayout,
  isDestructiveContentRowAction,
} from "@/views/admin/views/content/actions/row-actions-model";
import {
  CONTENT_VISIBILITY_ICONS,
  ContentVisibilityDialog,
} from "@/views/admin/views/content/actions/visibility-dialog";
import { contentDuplicateErrorMessage } from "@/views/admin/views/content/lib/duplicate-feedback";
import { contentErrorKey } from "@/views/admin/views/content/lib/mutation-feedback";
import { contentRowTitle } from "@/views/admin/views/content/table/columns";

import { useAdminPermission } from "../permissions";
import {
  contentApiTarget,
  deleteContentRow,
  duplicateContentRow,
  invalidateContentList,
  moveContentRow,
  readDuplicatedContent,
  setContentPublication,
  setContentVisibility,
  trashContentRow,
} from "./query";
import { ContentFormDialogSlot, ContentRowPanelSlot } from "./slot-render";
import { contentAdminSlots, registeredContentRowPanels } from "./slots";

export interface ContentDuplicatedRecord {
  id: ContentId;
  row: ContentItem;
  title: string;
}

export interface ContentRowActionsProps {
  entry: RegisteredFrontendContentType;
  labelField: (name: string) => string;
  /** The language the list is being read in. */
  locale: string;
  onDuplicated?: (copy: ContentDuplicatedRecord) => void;
  row: ContentRowData;
  /** The content type's noun, as this administrator reads it. */
  singular: string;
}

/** The version a row is at, or `1` for a content type without revisions. */
const versionOf = (row: ContentRowData): number =>
  typeof row.version === "number" ? row.version : 1;

const isEditorialAction = (
  id: ContentRowActionId,
): id is ContentEditorialActionId =>
  (CONTENT_EDITORIAL_ACTION_IDS as readonly string[]).includes(id);

const useMutationToast = () => {
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");

  return React.useCallback(
    (result: ContentRowMutationResult) => {
      const errorKey = contentErrorKey(result.status, {
        ...(result.conflict ? { conflict: result.conflict } : {}),
        ...(result.delivery ? { delivery: result.delivery } : {}),
      });

      toast.error(tErrors("title"), {
        description: errorKey
          ? tContentErrors(errorKey)
          : tErrors("internal_server_error"),
      });
    },
    [tContentErrors, tErrors],
  );
};

const PublishRowAction = ({
  entry,
  row,
  singular,
  title,
}: {
  entry: RegisteredFrontendContentType;
  row: ContentRowData;
  singular: string;
  title: string;
}) => {
  const { definition, pluginId } = entry;
  const tPublish = useTranslations("core.content.publish");
  const tUnpublish = useTranslations("core.content.unpublish");
  const tActions = useTranslations("core.content.actions");
  const tVisibility = useTranslations("core.content.visibility");
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const canPublish = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.publish,
    plugin: pluginId,
  });

  if (!definition.publication.enabled || !canPublish) return null;

  const { action, destructive: published } = contentPublicationTransition(
    row.status,
  );
  const t = published ? tUnpublish : tPublish;
  const label = tActions(action);
  const Icon = published ? FileIcon : PaperPlaneTiltIcon;
  const description = t.rich("desc", {
    title: () => <span className="text-foreground font-bold">{title}</span>,
  });

  return (
    <ConfirmActionAlertDialog
      description={
        action === "publish" && isContentHidden({ hiddenAt: row.hiddenAt }) ? (
          <>
            {description} {tVisibility("publish_note")}
          </>
        ) : (
          description
        )
      }
      icon={<Icon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        const result = await setContentPublication(queryClient, {
          action,
          contentTypeId: definition.id,
          id: row.id,
          target: contentApiTarget(definition, pluginId),
        });

        if (result.error !== undefined) {
          showError(result);

          return;
        }

        toast.success(t("success", { name: singular }), {
          description: title,
        });
        onClose();
      }}
      submitVariant={published ? "destructive" : "default"}
      textSubmit={t("confirm")}
      title={t("title", { name: singular })}
    >
      <TooltipGroupTrigger
        content={label}
        render={
          <Button aria-label={label} size="icon" variant="ghost">
            <ActionSwapIcon value={action}>
              <Icon aria-hidden className="size-4" weight="duotone" />
            </ActionSwapIcon>
          </Button>
        }
      />
    </ConfirmActionAlertDialog>
  );
};

const EditRowAction = ({
  entry,
  row,
  singular,
  title,
}: {
  entry: RegisteredFrontendContentType;
  row: ContentRowData;
  singular: string;
  title: string;
}) => {
  const { definition, pluginId } = entry;
  const label = useTranslations("core.content.actions")("edit");
  const canEdit = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.edit,
    plugin: pluginId,
  });
  const formDialog = contentAdminSlots().FormDialog;

  if (!canEdit) return null;

  const button = (
    <Button aria-label={label} size="icon" variant="ghost">
      <PencilIcon aria-hidden className="size-4" weight="duotone" />
    </Button>
  );

  if (definition.admin.edit.mode === "page") {
    return (
      <TooltipGroupTrigger
        content={label}
        render={
          <Button
            aria-label={label}
            nativeButton={false}
            render={<Link to={contentEditHref(definition, row.id)} />}
            size="icon"
            variant="ghost"
          >
            <PencilIcon aria-hidden className="size-4" weight="duotone" />
          </Button>
        }
      />
    );
  }

  // Dialog mode with nothing registered to open: no control at all, rather than
  // a pencil that does nothing. The record is still reachable - `admin.edit.mode`
  // only decides where the form appears, and the API is unchanged either way.
  if (!formDialog) return null;

  return (
    <ContentFormDialogSlot
      action="edit"
      dialog={formDialog}
      entry={entry}
      row={row}
      singular={singular}
      title={title}
    >
      <TooltipGroupTrigger content={label} render={button} />
    </ContentFormDialogSlot>
  );
};

/** The icon each row action wears. Order and gating are the shared model's. */
const ACTION_ICONS: Record<
  Exclude<ContentRowActionId, "visibility">,
  React.ReactNode
> = {
  access: <LockIcon aria-hidden weight="duotone" />,
  activity: <PulseIcon aria-hidden weight="duotone" />,
  delete: <TrashIcon aria-hidden weight="duotone" />,
  delivery: <LinkIcon aria-hidden weight="duotone" />,
  duplicate: <CopySimpleIcon aria-hidden weight="duotone" />,
  history: <ClockCounterClockwiseIcon aria-hidden weight="duotone" />,
  move: <FolderOpenIcon aria-hidden weight="duotone" />,
  preview: <EyeIcon aria-hidden weight="duotone" />,
  schedule: <CalendarDotsIcon aria-hidden weight="duotone" />,
};

interface ContentRowPanelProps {
  finalFocus: React.RefObject<HTMLButtonElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
}

const DuplicateRowPanel = ({
  entry,
  finalFocus,
  labelField,
  locale,
  onDuplicated,
  onOpenChange,
  open,
  row,
  singular,
  title,
}: ContentRowActionsProps & ContentRowPanelProps) => {
  const { definition, pluginId } = entry;
  const tDuplicate = useTranslations("core.content.duplicate");
  const tErrors = useTranslations("core.global.errors");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const target = contentApiTarget(definition, pluginId);

  const duplicate = async (): Promise<boolean> => {
    const result = await duplicateContentRow(queryClient, {
      contentTypeId: definition.id,
      id: row.id,
      target,
    });

    if (!result.duplicated) {
      const message = contentDuplicateErrorMessage(result.duplicate, {
        labelField,
        list: names => format.list(names),
      });

      if (message) {
        toast.error(tErrors("title"), {
          description: tDuplicate(`errors.${message.key}`, message.values),
        });
      } else {
        showError(result);
      }

      return false;
    }

    const { id, row: fallback, skippedLocales } = result.duplicated;
    const copy = await readDuplicatedContent(queryClient, {
      definition,
      fallback,
      id,
      locale,
      pluginId,
    });

    toast.success(tDuplicate("success", { name: singular }), {
      description: copy.title,
    });
    if (skippedLocales.length > 0) {
      toast.info(tDuplicate("skipped_title"), {
        description: tDuplicate("skipped", {
          locales: format.list(skippedLocales),
        }),
      });
    }

    onDuplicated?.({ id, row: copy.row, title: copy.title });

    return true;
  };

  return (
    <ContentDuplicateDialog
      finalFocus={finalFocus}
      onConfirm={duplicate}
      onOpenChange={onOpenChange}
      open={open}
      singular={singular}
      title={title}
    />
  );
};

const VisibilityRowPanel = ({
  action,
  entry,
  finalFocus,
  onOpenChange,
  open,
  row,
  singular,
  title,
}: ContentRowPanelProps &
  Pick<ContentRowActionsProps, "entry" | "row" | "singular"> & {
    action: ContentVisibilityAction;
  }) => {
  const { definition, pluginId } = entry;
  const t = useTranslations("core.content");
  const tVisibility = useTranslations("core.content.visibility");
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const target = contentApiTarget(definition, pluginId);

  const toggleVisibility = async (): Promise<boolean> => {
    const result = await setContentVisibility(queryClient, {
      action,
      contentTypeId: definition.id,
      expectedVersion: definition.editorial.enabled
        ? versionOf(row)
        : undefined,
      id: row.id,
      target,
    });

    if (result.error !== undefined) {
      if (result.conflict?.code === "CONTENT_VERSION_CONFLICT") {
        await invalidateContentList(queryClient, definition.id);
        toast.error(tVisibility("conflict.title"), {
          description: tVisibility("conflict.desc"),
        });

        return false;
      }

      showError(result);

      return false;
    }

    toast.success(t(`${action}.success`, { name: singular }), {
      description: title,
    });

    return true;
  };

  return (
    <ContentVisibilityDialog
      action={action}
      finalFocus={finalFocus}
      onConfirm={toggleVisibility}
      onOpenChange={onOpenChange}
      open={open}
      singular={singular}
      title={title}
    />
  );
};

const MoveRowPanel = ({
  entry,
  finalFocus,
  labelField,
  onOpenChange,
  open,
  row,
  singular,
  title,
}: ContentRowPanelProps &
  Pick<
    ContentRowActionsProps,
    "entry" | "labelField" | "row" | "singular"
  >) => {
  const { definition, pluginId } = entry;
  const tMove = useTranslations("core.content.move");
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const target = contentApiTarget(definition, pluginId);
  const field = definition.move.field ?? "";
  const fieldLabel = labelField(field);
  const current = row[field];

  const move = async (to: ContentId): Promise<boolean> => {
    const result = await moveContentRow(queryClient, {
      contentTypeId: definition.id,
      expectedVersion: definition.editorial.enabled
        ? versionOf(row)
        : undefined,
      id: row.id,
      target,
      to,
    });

    if (result.error !== undefined) {
      if (result.conflict?.code === "CONTENT_VERSION_CONFLICT") {
        await invalidateContentList(queryClient, definition.id);
        toast.error(tMove("conflict.title"), {
          description: tMove("conflict.desc"),
        });

        return false;
      }

      showError(result);

      return false;
    }

    if (result.changed === false) {
      toast.info(tMove("unchanged", { field: fieldLabel }), {
        description: title,
      });

      return true;
    }

    toast.success(tMove("success", { name: singular }), {
      description: title,
    });

    return true;
  };

  return (
    <ContentMoveDialog
      definition={definition}
      description={tMove.rich("desc", {
        field: fieldLabel,
        title: () => <span className="text-foreground font-bold">{title}</span>,
      })}
      fieldLabel={fieldLabel}
      finalFocus={finalFocus}
      {...(typeof current === "number" || typeof current === "string"
        ? { initial: current }
        : {})}
      onMove={move}
      onOpenChange={onOpenChange}
      open={open}
      target={target}
      title={tMove("title", { name: singular })}
    />
  );
};

/**
 * The signed-in admin's row-action permissions for one content type. With a
 * Recycle Bin, the delete action is "Move to Recycle Bin", gated on
 * `can_trash`: deleting for good is the bin's purge.
 */
const useContentRowPermissions = (
  module: string,
  plugin: string,
  trash = false,
) => {
  const can = (permission: string) => ({ module, permission, plugin });

  return {
    canCreate: useAdminPermission(can(CONTENT_PERMISSIONS.create)),
    canDelete: useAdminPermission(
      can(trash ? CONTENT_PERMISSIONS.trash : CONTENT_PERMISSIONS.delete),
    ),
    canEdit: useAdminPermission(can(CONTENT_PERMISSIONS.edit)),
    canHide: useAdminPermission(can(CONTENT_PERMISSIONS.hide)),
    canMove: useAdminPermission(can(CONTENT_PERMISSIONS.move)),
    canPublish: useAdminPermission(can(CONTENT_PERMISSIONS.publish)),
    canView: useAdminPermission(can(CONTENT_PERMISSIONS.view)),
  };
};

const DeleteRowPanel = ({
  entry,
  finalFocus,
  onOpenChange,
  open,
  row,
  singular,
  title,
}: ContentRowPanelProps &
  Pick<ContentRowActionsProps, "entry" | "row" | "singular">) => {
  const { definition, pluginId } = entry;
  const tDelete = useTranslations("core.content.delete");
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const target = contentApiTarget(definition, pluginId);

  return (
    <ConfirmActionAlertDialog
      description={tDelete.rich("desc", {
        title: () => <span className="text-foreground font-bold">{title}</span>,
      })}
      finalFocus={finalFocus}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={async ({ onClose }) => {
        const result = await deleteContentRow(queryClient, {
          contentTypeId: definition.id,
          editorial: definition.editorial.enabled,
          id: row.id,
          target,
          version: definition.editorial.enabled ? versionOf(row) : undefined,
        });

        if (result.error !== undefined) {
          if (result.conflict?.code === "CONTENT_VERSION_CONFLICT") {
            toast.error(tDelete("conflict.title"), {
              description: tDelete("conflict.desc"),
            });

            return;
          }

          showError(result);

          return;
        }

        toast.success(tDelete("success", { name: singular }), {
          description: title,
        });
        onClose();
      }}
      open={open}
      textSubmit={tDelete("confirm")}
      title={tDelete("title", { name: singular })}
    />
  );
};

/**
 * "Move to Recycle Bin" for a content type with `trash`: reversible, so the
 * confirmation says how long it is kept, and the toast offers Undo - a
 * restore through the bin, for an admin who may restore.
 */
const TrashRowPanel = ({
  entry,
  finalFocus,
  onOpenChange,
  open,
  row,
  singular,
  title,
}: ContentRowPanelProps &
  Pick<ContentRowActionsProps, "entry" | "row" | "singular">) => {
  const { definition, pluginId } = entry;
  const tTrash = useTranslations("core.content.trash");
  const tDelete = useTranslations("core.content.delete");
  const queryClient = useQueryClient();
  const showError = useMutationToast();
  const target = contentApiTarget(definition, pluginId);
  const canRestore = useAdminPermission({
    module: "content_recycle_bin",
    permission: "can_restore",
    plugin: "@vitnode/core",
  });

  const undo = async (entryId: number) => {
    const { restoreContentTrashInBrowser } =
      await import("@/views/admin/views/core/content/recycle-bin/trash-mutations");
    const result = await restoreContentTrashInBrowser([entryId]);
    if (result.error || !result.results[0]?.ok) {
      toast.error(tTrash("undo_failed"));

      return;
    }
    await invalidateContentList(queryClient, definition.id);
    toast.success(tTrash("undone", { name: singular }), {
      description: title,
    });
  };

  return (
    <ConfirmActionAlertDialog
      description={tTrash.rich("desc", {
        days: definition.trash.retentionDays,
        title: () => <span className="text-foreground font-bold">{title}</span>,
      })}
      finalFocus={finalFocus}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={onOpenChange}
      onSubmit={async ({ onClose }) => {
        const result = await trashContentRow(queryClient, {
          contentTypeId: definition.id,
          id: row.id,
          target,
          version: definition.editorial.enabled ? versionOf(row) : undefined,
        });

        if (result.error !== undefined) {
          if (result.conflict?.code === "CONTENT_VERSION_CONFLICT") {
            toast.error(tDelete("conflict.title"), {
              description: tDelete("conflict.desc"),
            });

            return;
          }

          showError(result);

          return;
        }

        const { entryId } = result;
        toast.success(tTrash("success", { name: singular }), {
          ...(canRestore && entryId !== undefined
            ? {
                action: {
                  label: tTrash("undo"),
                  onClick: () => {
                    void undo(entryId);
                  },
                },
              }
            : {}),
          description: title,
        });
        onClose();
      }}
      open={open}
      submitVariant="default"
      textSubmit={tTrash("confirm")}
      title={tTrash("title", { name: singular })}
    />
  );
};

const ContentRowActionsMenu = ({
  entry,
  labelField,
  locale,
  onDuplicated,
  row,
  singular,
  title,
}: ContentRowActionsProps & { title: string }) => {
  const { definition, pluginId } = entry;
  const t = useTranslations("core.content");
  const queryClient = useQueryClient();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuTriggerRef = React.useRef<HTMLButtonElement>(null);
  const [panel, setPanel] = React.useState<null | {
    id: ContentRowActionId;
    open: boolean;
  }>(null);

  const {
    canCreate,
    canDelete,
    canEdit,
    canHide,
    canMove,
    canPublish,
    canView,
  } = useContentRowPermissions(
    definition.permissionModule,
    pluginId,
    definition.trash.enabled,
  );

  const visibility = contentVisibilityTransition({
    hiddenAt: row.hiddenAt,
  });
  const slots = contentAdminSlots();
  const items = contentRowActionIds({
    access: definition.access.scope.enabled,
    canCreate,
    canDelete,
    canEdit,
    canHide,
    canMove,
    canPublish,
    canView,
    delivery: definition.delivery.enabled,
    duplication: definition.duplication.enabled,
    editorial: definition.editorial.enabled,
    move: definition.move.enabled,
    preview: definition.editorial.preview.enabled,
    renderable: [
      ...CONTENT_LIST_ACTION_IDS,
      ...registeredContentRowPanels(slots),
    ],
    scheduling: definition.editorial.scheduling.enabled,
    visibility: definition.visibility.enabled,
  }).map(id => ({
    destructive: isDestructiveContentRowAction(id),
    icon:
      id === "visibility"
        ? CONTENT_VISIBILITY_ICONS[visibility.action]
        : ACTION_ICONS[id],
    id,
    label: t(
      `actions.${
        id === "visibility"
          ? visibility.action
          : id === "delete" && definition.trash.enabled
            ? "trash"
            : id
      }`,
    ),
  }));

  if (items.length === 0) return null;

  const ids = contentRowActionLayout(items.map(item => item.id));
  const layout = {
    inline: items.filter(item => ids.inline.includes(item.id)),
    menu: items.filter(item => ids.menu.includes(item.id)),
  };

  const closePanel = (open: boolean) => {
    if (open) return;

    setPanel(current => (current ? { ...current, open: false } : null));
  };

  const openInline =
    (id: ContentRowActionId) => (event: React.MouseEvent<HTMLElement>) => {
      triggerRef.current = event.currentTarget as HTMLButtonElement;
      setPanel({ id, open: true });
    };

  const rowPanel =
    panel && isEditorialAction(panel.id)
      ? slots.rowPanels?.[panel.id]
      : undefined;

  return (
    <>
      {layout.inline.map(item => (
        <TooltipGroupTrigger
          content={item.label}
          key={item.id}
          render={
            <Button
              aria-label={item.label}
              onClick={openInline(item.id)}
              size="icon"
              variant={item.destructive ? "destructive" : "ghost"}
            />
          }
        >
          {item.icon}
        </TooltipGroupTrigger>
      ))}

      {layout.menu.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={menuTriggerRef}
            render={
              <TooltipGroupTrigger
                content={t("table.more_actions")}
                render={
                  <Button
                    aria-label={t("table.more_actions")}
                    size="icon"
                    variant="ghost"
                  />
                }
              />
            }
          >
            <DotsThreeIcon aria-hidden className="size-4" weight="duotone" />
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-64">
            {layout.menu.map((item, index) => (
              <React.Fragment key={item.id}>
                {item.destructive && index > 0 ? (
                  <DropdownMenuSeparator />
                ) : null}

                <DropdownMenuItem
                  onClick={() => {
                    triggerRef.current = menuTriggerRef.current;
                    setPanel({ id: item.id, open: true });
                  }}
                  variant={item.destructive ? "destructive" : "default"}
                >
                  {item.icon}
                  {item.label}
                </DropdownMenuItem>
              </React.Fragment>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      {panel?.id === "duplicate" ? (
        <DuplicateRowPanel
          entry={entry}
          finalFocus={triggerRef}
          labelField={labelField}
          locale={locale}
          onDuplicated={onDuplicated}
          onOpenChange={closePanel}
          open={panel.open}
          row={row}
          singular={singular}
          title={title}
        />
      ) : null}

      {panel?.id === "move" ? (
        <MoveRowPanel
          entry={entry}
          finalFocus={triggerRef}
          labelField={labelField}
          onOpenChange={closePanel}
          open={panel.open}
          row={row}
          singular={singular}
          title={title}
        />
      ) : null}

      {panel?.id === "visibility" ? (
        <VisibilityRowPanel
          action={visibility.action}
          entry={entry}
          finalFocus={triggerRef}
          onOpenChange={closePanel}
          open={panel.open}
          row={row}
          singular={singular}
          title={title}
        />
      ) : null}

      {panel?.id === "access" ? (
        <ContentAccessDialog
          formKey={0}
          onOpenChange={closePanel}
          onSaved={async () => {
            await invalidateContentList(queryClient, definition.id);
          }}
          open={panel.open}
          scopeId={String(row.id)}
          scopeName={title}
          scopeNames={new Map([[String(row.id), title]])}
          target={{
            family: definition.id,
            module: `content/${definition.permissionModule}`,
            pluginId,
          }}
        />
      ) : null}

      {panel?.id === "delete" && definition.trash.enabled ? (
        <TrashRowPanel
          entry={entry}
          finalFocus={triggerRef}
          onOpenChange={closePanel}
          open={panel.open}
          row={row}
          singular={singular}
          title={title}
        />
      ) : null}

      {panel?.id === "delete" && !definition.trash.enabled ? (
        <DeleteRowPanel
          entry={entry}
          finalFocus={triggerRef}
          onOpenChange={closePanel}
          open={panel.open}
          row={row}
          singular={singular}
          title={title}
        />
      ) : null}

      {rowPanel && panel ? (
        <ContentRowPanelSlot
          currentVersion={versionOf(row)}
          entry={entry}
          finalFocus={triggerRef}
          itemId={row.id}
          {...(definition.localization.enabled ? { locale } : {})}
          onOpenChange={closePanel}
          open={panel.open}
          panel={rowPanel}
          singular={singular}
          title={title}
          {...(definition.editorial.enabled ? { version: versionOf(row) } : {})}
        />
      ) : null}
    </>
  );
};

export const ContentRowActions = ({
  entry,
  labelField,
  locale,
  onDuplicated,
  row,
  singular,
}: ContentRowActionsProps) => {
  const title = contentRowTitle(entry.definition, row);

  return (
    <TooltipProvider>
      <TooltipGroup>
        <PublishRowAction
          entry={entry}
          row={row}
          singular={singular}
          title={title}
        />
        <EditRowAction
          entry={entry}
          row={row}
          singular={singular}
          title={title}
        />
        <ContentRowActionsMenu
          entry={entry}
          labelField={labelField}
          locale={locale}
          onDuplicated={onDuplicated}
          row={row}
          singular={singular}
          title={title}
        />
      </TooltipGroup>
    </TooltipProvider>
  );
};
