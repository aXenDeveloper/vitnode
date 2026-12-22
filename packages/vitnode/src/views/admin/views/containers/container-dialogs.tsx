import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";
import type { ContentContainerContentDisposal } from "@vitnode/api/content/containers/types";

import { ArrowClockwiseIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { contentNouns } from "@vitnode/api/content/admin/labels";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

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
import type { ContainerSelectOption } from "./container-select";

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

export const ContentContainerSheet = ({
  formKey,
  onOpenChange,
  open,
  ...form
}: Omit<ContentContainerFormProps, "container"> & {
  container: AdminContentContainer | undefined;
  formKey: number;
  mode: "create" | "edit";
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.containers");
  const { container, mode, ...rest } = form;
  const isEdit = mode === "edit";

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        side="right"
      >
        <SheetHeader className="border-b pe-12">
          <SheetTitle className="text-balance">
            {t(
              isEdit ? "edit.title" : "create.title",
              contentNounArgs(form.labels.singular),
            )}
          </SheetTitle>
          <SheetDescription className="truncate">
            {isEdit && container
              ? containerLabel(container)
              : t("create.desc", contentNounArgs(form.labels.singular))}
          </SheetDescription>
        </SheetHeader>

        {isEdit && !container ? null : (
          <React.Suspense
            fallback={<FormFieldsPendingSkeleton footer="sheet" />}
          >
            <ContentContainerFormContent
              container={isEdit ? container : undefined}
              key={formKey}
              {...rest}
            />
          </React.Suspense>
        )}
      </SheetContent>
    </Dialog>
  );
};

export const ContentContainerPoliciesSheet = ({
  container,
  formKey,
  onOpenChange,
  open,
  ...form
}: Omit<ContentContainerPoliciesFormProps, "container"> & {
  container: AdminContentContainer | undefined;
  formKey: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("core.containers.policies");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        side="right"
      >
        <SheetHeader className="border-b pe-12">
          <SheetTitle className="text-balance">{t("title")}</SheetTitle>
          <SheetDescription className="truncate">
            {container ? containerLabel(container) : null}
          </SheetDescription>
        </SheetHeader>

        {container ? (
          <React.Suspense
            fallback={<FormFieldsPendingSkeleton footer="sheet" />}
          >
            <ContentContainerPoliciesFormContent
              container={container}
              key={formKey}
              {...form}
            />
          </React.Suspense>
        ) : null}
      </SheetContent>
    </Dialog>
  );
};

const ContentContainerDeleteForm = React.lazy(async () =>
  import("./container-delete-form").then(module => ({
    default: module.ContentContainerDeleteForm,
  })),
);

const UsageList = ({ usage }: { usage: AdminContentContainerUsage[] }) => {
  const tRoot = useTranslations();

  return (
    <ul className="bg-muted/50 flex flex-col gap-1 rounded-md p-3 text-sm leading-relaxed">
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

const DeleteBody = ({
  childCount,
  container,
  definitionId,
  onDelete,
  onOpenChange,
  singular,
  target,
  targets,
}: {
  childCount: number;
  container: AdminContentContainer;
  definitionId: string;
  onDelete: (
    id: number,
    content?: ContentContainerContentDisposal,
  ) => Promise<ContentContainerMutationResult<null>>;
  onOpenChange: (open: boolean) => void;
  singular: string;
  target: ContentContainerApiTarget;
  /** Every container of the collection, in tree order, as move targets. */
  targets: readonly ContainerSelectOption[];
}) => {
  const t = useTranslations("core.containers");
  const name = containerLabel(container);
  const [isPending, startTransition] = React.useTransition();
  const [refusal, setRefusal] = React.useState<null | string>(() =>
    childCount > 0 ? t("errors.hasChildren") : null,
  );
  const refusalId = React.useId();
  const usage = useQuery({
    ...contentContainerUsageQuery({ definitionId, id: container.id, target }),
    enabled: childCount === 0,
  });
  const holdsContent = (usage.data?.length ?? 0) > 0;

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
        ? t("delete.movedDesc", { name, target: moveTarget.label })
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
    if (childCount === 0 && usage.isPending) {
      return <DeletePending label={t("delete.content.checking")} />;
    }

    if (childCount === 0 && usage.isError) {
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
          <UsageList usage={usage.data ?? []} />
          {refusalAlert}
          <React.Suspense
            fallback={<DeletePending label={t("delete.content.checking")} />}
          >
            <ContentContainerDeleteForm
              name={name}
              onSubmit={remove}
              targets={targets.filter(option => option.id !== container.id)}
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
            disabled={childCount > 0 || usage.isPending || usage.isError}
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
}) => (
  <AlertDialog onOpenChange={onOpenChange} open={open}>
    <AlertDialogContent>
      {container ? (
        <DeleteBody
          container={container}
          key={container.id}
          onOpenChange={onOpenChange}
          {...props}
        />
      ) : null}
    </AlertDialogContent>
  </AlertDialog>
);
