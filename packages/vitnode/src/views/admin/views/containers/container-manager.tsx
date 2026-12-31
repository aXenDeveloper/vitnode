import type { ContentContainerLabels } from "@vitnode/api/content/admin/containers";
import type {
  AnyContentContainerDefinition,
  ContentContainerContentDisposal,
} from "@vitnode/api/content/containers/types";

import { ArrowSquareOutIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { getIntlRuntime } from "@/tanstack/i18n/runtime";
import { ContentAccessDialog } from "@/views/admin/views/access/access-dialog";

import type {
  ContentContainerIconUpload,
  ContentContainerSave,
} from "./container-form-content";
import type { ContentContainerPoliciesSave } from "./container-policies-form";
import type {
  AdminContentContainer,
  ContentContainerMutationResult,
} from "./container-request";
import type { ContainerRowActions } from "./container-row";

import { contentNounArgs } from "../content/content-labels";
import {
  ContentContainerDeleteDialog,
  ContentContainerPoliciesSheet,
  ContentContainerSheet,
} from "./container-dialogs";
import { containerLabel } from "./container-display";
import { ContainerList } from "./container-list";
import { ContainerListState } from "./container-list-state";
import { invalidateContentContainers } from "./container-query";
import { contentContainerApiTarget } from "./container-request";
import { containerSelectOptions } from "./container-select";
import { containerPublicHref } from "./container-slug-url";
import { rootContainerMove, shiftContainerMove } from "./container-tree";
import { useContainerTree } from "./use-container-tree";

export interface ContentContainerManagerProps {
  definition: AnyContentContainerDefinition;
  error?: unknown;
  icon?: React.ReactNode;
  isPending: boolean;
  labels: ContentContainerLabels;
  onDelete: (
    id: number,
    content?: ContentContainerContentDisposal,
  ) => Promise<ContentContainerMutationResult<null>>;
  onMove: (move: {
    id: number;
    parentId: null | number;
    position: number;
  }) => Promise<ContentContainerMutationResult<null>>;
  onRetry: () => void;
  onSave: ContentContainerSave;
  onSavePolicies?: ContentContainerPoliciesSave;
  onUploadIcon: ContentContainerIconUpload;
  pluginId: string;
  records: AdminContentContainer[] | undefined;
}

const useOverlay = () => {
  const [state, setState] = React.useState<{
    id: null | number;
    isOpen: boolean;
    parentId: null | number;
    session: number;
  }>({ id: null, isOpen: false, parentId: null, session: 0 });

  return {
    ...state,
    setOpen: (isOpen: boolean) => {
      setState(current => ({ ...current, isOpen }));
    },
    show: (next: { id?: number; parentId?: null | number }) => {
      setState(current => ({
        id: next.id ?? null,
        isOpen: true,
        parentId: next.parentId ?? null,
        session: current.session + 1,
      }));
    },
  };
};

const ContainerAccessDialog = ({
  containers,
  definition,
  formKey,
  onOpenChange,
  open,
  openedId,
  pluginId,
}: Pick<ContentContainerManagerProps, "definition" | "pluginId"> & {
  containers: readonly AdminContentContainer[];
  formKey: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** The container whose rules are open. */
  openedId: null | number;
}) => {
  const queryClient = useQueryClient();
  const opened = containers.find(record => record.id === openedId);

  return (
    <ContentAccessDialog
      formKey={formKey}
      onOpenChange={onOpenChange}
      onSaved={async () => {
        await invalidateContentContainers(queryClient, definition.id);
      }}
      open={open}
      scopeId={opened ? String(opened.id) : null}
      scopeName={opened ? containerLabel(opened) : ""}
      scopeNames={
        new Map(
          containers.map(record => [String(record.id), containerLabel(record)]),
        )
      }
      target={{
        family: definition.id,
        module: `content/${definition.admin.permissionModule}`,
        pluginId,
      }}
    />
  );
};

export const ContentContainerManager = ({
  definition,
  error,
  icon,
  isPending,
  labels,
  onDelete,
  onMove,
  onRetry,
  onSave,
  onSavePolicies,
  onUploadIcon,
  pluginId,
  records,
}: ContentContainerManagerProps) => {
  const t = useTranslations("core.containers");
  const tGlobal = useTranslations("core.global");
  const locale = useLocale();
  const { localeRouting: routing } = getIntlRuntime();
  const permissionOf = (permission: string) => ({
    module: definition.admin.permissionModule,
    permission,
    plugin: pluginId,
  });
  const canCreate = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.create),
  );
  const canEdit = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.edit),
  );
  const canDelete = useAdminStaffPermission(
    permissionOf(CONTENT_PERMISSIONS.delete),
  );
  const tree = useContainerTree({ canEdit, definition, onMove, records });
  const {
    canMove,
    childCounts,
    commitMove,
    expand,
    ordered,
    recordOf,
    rules,
    toggle,
  } = tree;
  const { redirectField } = definition;
  // A container with a redirect is only a link, so nothing can be filed in it.
  const deleteTargets = React.useMemo(
    () =>
      containerSelectOptions(
        (records ?? []).filter(
          record =>
            redirectField === undefined || !record.metadata[redirectField],
        ),
      ),
    [records, redirectField],
  );

  const sheet = useOverlay();
  const [sheetMode, setSheetMode] = React.useState<"create" | "edit">("create");
  const deleting = useOverlay();
  const policies = useOverlay();
  const access = useOverlay();

  const actions: ContainerRowActions = {
    onAddChild: parentId => {
      expand(parentId);
      setSheetMode("create");
      sheet.show({ parentId });
    },
    onDelete: id => {
      deleting.show({ id });
    },
    onEdit: id => {
      setSheetMode("edit");
      sheet.show({ id });
    },
    onMoveInside: (id, parentId) => {
      commitMove({ id, parentId, position: childCounts.get(parentId) ?? 0 });
    },
    onMoveToRoot: id => {
      const move = rootContainerMove(ordered, id);
      if (move) commitMove(move);
    },
    onAccess: definition.access.enabled
      ? id => {
          access.show({ id });
        }
      : undefined,
    onPolicies:
      definition.policies.enabled && onSavePolicies
        ? id => {
            policies.show({ id });
          }
        : undefined,
    onShift: (id, step) => {
      const move = shiftContainerMove(ordered, id, step);
      if (move) commitMove(move);
    },
    onToggle: toggle,
  };

  const openCreate = () => {
    setSheetMode("create");
    sheet.show({});
  };

  const createButton = canCreate ? (
    <Button onClick={openCreate}>
      <PlusIcon aria-hidden />
      {t("create.title", contentNounArgs(labels.singular))}
    </Button>
  ) : null;

  const indexHref = containerPublicHref({ definition, locale, routing });
  const viewSiteButton = indexHref ? (
    // A real link, not `Button render`: that would announce it as a button.
    <a
      className={buttonVariants({ variant: "outline" })}
      href={indexHref}
      rel="noopener noreferrer"
      target="_blank"
    >
      <ArrowSquareOutIcon aria-hidden="true" />
      {t("list.viewIndex", contentNounArgs(labels.plural))}
      <span className="sr-only">{tGlobal("opens_in_new_tab")}</span>
    </a>
  ) : null;

  const deletingContainer = recordOf(deleting.id);
  const total = records === undefined ? undefined : ordered.length;
  const titleCreateButton = total ? createButton : null;

  return (
    <>
      <PageTitle className="mb-0" desc={labels.desc} h1={labels.title}>
        {viewSiteButton || titleCreateButton ? (
          <div className="flex flex-wrap items-center gap-2 max-sm:*:grow max-sm:*:px-2.5">
            {viewSiteButton}
            {titleCreateButton}
          </div>
        ) : null}
      </PageTitle>

      <ContainerListState
        createButton={createButton}
        error={error}
        isPending={isPending}
        onRetry={onRetry}
        plural={labels.plural}
        total={total}
      >
        <ContainerList
          actions={actions}
          definition={definition}
          icon={icon}
          permissions={{ canCreate, canDelete, canEdit, canMove }}
          plural={labels.plural}
          tree={tree}
        />
      </ContainerListState>

      <ContentContainerSheet
        container={recordOf(sheet.id)}
        definition={definition}
        formKey={sheet.session}
        labels={labels}
        mode={sheetMode}
        onOpenChange={sheet.setOpen}
        onSave={onSave}
        onUploadIcon={onUploadIcon}
        open={sheet.isOpen}
        parentId={sheet.parentId}
        pluginId={pluginId}
        records={ordered}
        rules={rules}
      />

      {definition.policies.enabled && onSavePolicies ? (
        <ContentContainerPoliciesSheet
          container={recordOf(policies.id)}
          definition={definition}
          formKey={policies.session}
          onOpenChange={policies.setOpen}
          onSavePolicies={onSavePolicies}
          open={policies.isOpen}
          pluginId={pluginId}
          records={ordered}
          singular={labels.singular}
        />
      ) : null}

      {definition.access.enabled ? (
        <ContainerAccessDialog
          containers={ordered}
          definition={definition}
          formKey={access.session}
          onOpenChange={access.setOpen}
          open={access.isOpen}
          openedId={access.id}
          pluginId={pluginId}
        />
      ) : null}

      <ContentContainerDeleteDialog
        childCount={
          deletingContainer ? (childCounts.get(deletingContainer.id) ?? 0) : 0
        }
        container={deletingContainer}
        definitionId={definition.id}
        onDelete={onDelete}
        onOpenChange={deleting.setOpen}
        open={deleting.isOpen}
        singular={labels.singular}
        target={contentContainerApiTarget({ definition, pluginId })}
        targets={deleteTargets}
      />
    </>
  );
};
