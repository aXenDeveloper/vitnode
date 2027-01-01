import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";
import type {
  AnyContentContainerDefinition,
  ContentContainerContentDisposal,
} from "@vitnode/api/content/containers/types";

import { ArrowClockwiseIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { contentNouns } from "@vitnode/api/content/admin/labels";
import { contentContainerSubtreeIds } from "@vitnode/api/content/containers/tree";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { SettingsEditorDialogContent } from "@/components/settings-editor/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { isAdminRequestError } from "@/views/admin/admin-request";

import type { ContentContainerFormProps } from "./container-form-content";
import type { ContentContainerPoliciesFormProps } from "./container-policies-form";
import type {
  AdminContentContainer,
  AdminContentContainerUsage,
  ContentContainerApiTarget,
  ContentContainerMutationResult,
} from "./container-request";

import { contentNounArgs } from "../content/content-labels";
import { containerLabel } from "./container-display";
import {
  contentContainerErrorKey,
  contentContainerUsageQuery,
} from "./container-query";

const ContentContainerFormContent = React.lazy(async () =>
  import("./container-form-content").then(module => ({
    default: module.ContentContainerFormContent,
  })),
);

const ContentContainerPoliciesFormContent = React.lazy(async () =>
  import("./container-policies-form").then(module => ({
    default: module.ContentContainerPoliciesFormContent,
  })),
);

interface ContainerSheetProps {
  container: AdminContentContainer | undefined;
  formKey: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

const ContainerSheetFrame = ({
  children,
  desc,
  onOpenChange,
  open,
  title,
}: Pick<ContainerSheetProps, "onOpenChange" | "open"> & {
  children: React.ReactNode;
  desc: null | string;
  title: string;
}) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <SheetContent
      className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      side="right"
    >
      <SheetHeader className="border-b pe-12">
        <SheetTitle className="text-balance">{title}</SheetTitle>
        <SheetDescription className="truncate">{desc}</SheetDescription>
      </SheetHeader>

      <React.Suspense fallback={<FormFieldsPendingSkeleton footer="sheet" />}>
        {children}
      </React.Suspense>
    </SheetContent>
  </Dialog>
);

/** The create and edit form: a side sheet, or a dialog for a container with `settings`. */
export const ContentContainerFormOverlay = ({
  container,
  formKey,
  mode,
  onOpenChange,
  open,
  ...form
}: ContainerSheetProps &
  Omit<ContentContainerFormProps, "container"> & {
    mode: "create" | "edit";
  }) => {
  const t = useTranslations("core.containers");
  const isEdit = mode === "edit";
  const noun = contentNounArgs(form.labels.singular);
  const title = t(isEdit ? "edit.title" : "create.title", noun);
  const desc =
    isEdit && container ? containerLabel(container) : t("create.desc", noun);
  const content =
    isEdit && !container ? null : (
      <ContentContainerFormContent
        container={isEdit ? container : undefined}
        key={formKey}
        {...form}
      />
    );

  if (form.settings) {
    return (
      <Dialog onOpenChange={onOpenChange} open={open}>
        <SettingsEditorDialogContent description={desc} title={title}>
          {content}
        </SettingsEditorDialogContent>
      </Dialog>
    );
  }

  return (
    <ContainerSheetFrame
      desc={desc}
      onOpenChange={onOpenChange}
      open={open}
      title={title}
    >
      {content}
    </ContainerSheetFrame>
  );
};

export const ContentContainerPoliciesSheet = ({
  container,
  formKey,
  onOpenChange,
  open,
  ...form
}: ContainerSheetProps &
  Omit<ContentContainerPoliciesFormProps, "container">) => {
  const t = useTranslations("core.containers.policies");

  return (
    <ContainerSheetFrame
      desc={container ? containerLabel(container) : null}
      onOpenChange={onOpenChange}
      open={open}
      title={t("title")}
    >
      {container ? (
        <ContentContainerPoliciesFormContent
          container={container}
          key={formKey}
          {...form}
        />
      ) : null}
    </ContainerSheetFrame>
  );
};

const ContentContainerDeleteForm = React.lazy(async () =>
  import("./container-delete-form").then(module => ({
    default: module.ContentContainerDeleteForm,
  })),
);

const UsageList = ({
  nested,
  plural,
  usage,
}: {
  /** How many containers are inside, at any depth. */
  nested: number;
  plural: string;
  usage: AdminContentContainerUsage[];
}) => {
  const tRoot = useTranslations();
  const t = useTranslations("core.containers.delete.content");

  return (
    <ul className="bg-muted/50 flex flex-col gap-1 rounded-md p-3 text-sm leading-relaxed">
      {nested > 0 ? (
        <li className="flex items-center justify-between gap-4">
          <span className="truncate">
            {t("nested", contentNounArgs(plural))}
          </span>
          <span className="font-medium tabular-nums">{nested}</span>
        </li>
      ) : null}
      {usage.map(entry => (
        <li
          className="flex items-center justify-between gap-4"
          key={`${entry.pluginId}:${entry.contentTypeId}`}
        >
          <span className="truncate">
            {
              contentNouns(
                { id: entry.contentTypeId },
                entry.pluginId,
                tRoot as unknown as ContentLabelTranslator,
              ).plural
            }
          </span>
          <span className="font-medium tabular-nums">{entry.count}</span>
        </li>
      ))}
    </ul>
  );
};

const DeletePending = ({ label }: { label: string }) => (
  <div aria-busy="true" className="flex flex-col gap-3">
    <span className="sr-only" role="status">
      {label}
    </span>
    <Skeleton className="h-14 w-full" />
    <Skeleton className="h-16 w-full" />
    <Skeleton className="h-16 w-full" />
  </div>
);

/** What is inside a container, and where that can move when it is deleted. */
const deleteScope = (
  container: AdminContentContainer,
  records: readonly AdminContentContainer[],
  { hierarchy, redirectField }: AnyContentContainerDefinition,
) => {
  const subtree = contentContainerSubtreeIds(records, container.id);
  const levelsBelow =
    Math.max(
      container.depth,
      ...records.flatMap(({ depth, id }) => (subtree.has(id) ? [depth] : [])),
    ) - container.depth;

  return {
    nested: subtree.size - 1,
    targets: records.filter(
      ({ depth, id, metadata }) =>
        !subtree.has(id) &&
        // One with a redirect is only a link, so nothing can be filed in it.
        (redirectField === undefined || !metadata[redirectField]) &&
        (levelsBelow === 0 || depth + levelsBelow <= hierarchy.maxDepth),
    ),
  };
};

const DeleteBody = ({
  container,
  definition,
  icon,
  onDelete,
  onOpenChange,
  plural,
  records,
  singular,
  target,
}: {
  container: AdminContentContainer;
  definition: AnyContentContainerDefinition;
  icon?: React.ReactNode;
  onDelete: (
    id: number,
    content?: ContentContainerContentDisposal,
  ) => Promise<ContentContainerMutationResult<null>>;
  onOpenChange: (open: boolean) => void;
  plural: string;
  /** The whole collection, in tree order. */
  records: readonly AdminContentContainer[];
  singular: string;
  target: ContentContainerApiTarget;
}) => {
  const t = useTranslations("core.containers");
  const name = containerLabel(container);
  const [isPending, startTransition] = React.useTransition();
  const [refusal, setRefusal] = React.useState<null | string>(null);
  // As it was on opening: once deleted, the list changes before this closes.
  const [{ nested, targets }] = React.useState(() =>
    deleteScope(container, records, definition),
  );
  const refusalId = React.useId();
  const usage = useQuery(
    contentContainerUsageQuery({
      definitionId: definition.id,
      id: container.id,
      target,
    }),
  );
  const holdsContent =
    usage.data !== undefined && (nested > 0 || usage.data.length > 0);

  const remove = async (content?: ContentContainerContentDisposal) => {
    const result = await onDelete(container.id, content);

    if ("error" in result) {
      const message = t(contentContainerErrorKey(result.error));
      setRefusal(message);
      toast.error(t("delete.failed", { name }), { description: message });

      return;
    }

    const moveTarget =
      content?.action === "move"
        ? targets.find(option => option.id === content.targetId)
        : undefined;
    toast.success(t("delete.success", { name: singular }), {
      description: moveTarget
        ? t("delete.movedDesc", { name, target: containerLabel(moveTarget) })
        : content?.action === "delete"
          ? t("delete.deletedContentDesc", { name })
          : t("delete.successDesc", { name }),
    });
    onOpenChange(false);
  };

  const onConfirm = () => {
    startTransition(async () => {
      await remove();
    });
  };

  const refusalAlert = refusal ? (
    <p
      className="bg-destructive/10 text-destructive rounded-md p-3 text-sm leading-relaxed text-pretty"
      id={refusalId}
      role="alert"
    >
      {refusal}
    </p>
  ) : null;

  const body = (() => {
    if (usage.isPending) {
      return <DeletePending label={t("delete.content.checking")} />;
    }

    if (usage.isLoadingError) {
      const forbidden =
        isAdminRequestError(usage.error) && usage.error.status === 403;

      return (
        <div
          className="bg-destructive/10 text-destructive flex flex-col items-start gap-3 rounded-md p-3 text-sm leading-relaxed"
          role="alert"
        >
          <p className="text-pretty">
            {forbidden ? t("errors.forbidden") : t("delete.content.loadError")}
          </p>
          {forbidden ? null : (
            <Button
              isLoading={usage.isFetching}
              onClick={() => {
                void usage.refetch();
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden="true" />
              {t("delete.content.retry")}
            </Button>
          )}
        </div>
      );
    }

    if (holdsContent) {
      return (
        <>
          <UsageList nested={nested} plural={plural} usage={usage.data} />
          {refusalAlert}
          <React.Suspense
            fallback={<DeletePending label={t("delete.content.checking")} />}
          >
            <ContentContainerDeleteForm
              hasNested={nested > 0}
              icon={icon}
              name={name}
              onSubmit={remove}
              targets={targets}
            />
          </React.Suspense>
        </>
      );
    }

    return refusalAlert;
  })();

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle className="text-balance">
          {t("delete.title", { name })}
        </AlertDialogTitle>
        <AlertDialogDescription className="text-pretty">
          {holdsContent
            ? t("delete.content.intro", { name })
            : t("delete.desc", contentNounArgs(singular))}
        </AlertDialogDescription>
      </AlertDialogHeader>

      {body}

      {holdsContent ? null : (
        <AlertDialogFooter>
          <AlertDialogCancel>{t("delete.cancel")}</AlertDialogCancel>
          <Button
            aria-describedby={refusal ? refusalId : undefined}
            disabled={!usage.data}
            isLoading={isPending}
            onClick={onConfirm}
            type="button"
            variant="destructive"
          >
            <TrashIcon aria-hidden="true" weight="duotone" />
            {t("delete.confirm", contentNounArgs(singular))}
          </Button>
        </AlertDialogFooter>
      )}
    </>
  );
};

export const ContentContainerDeleteDialog = ({
  container,
  onOpenChange,
  open,
  ...props
}: Omit<React.ComponentProps<typeof DeleteBody>, "container"> & {
  container: AdminContentContainer | undefined;
  open: boolean;
}) => {
  // Once deleted, it leaves the list before the dialog has closed.
  const shown = useLastPresent(container ?? null);

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        {shown ? (
          <DeleteBody
            container={shown}
            key={shown.id}
            onOpenChange={onOpenChange}
            {...props}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
};
