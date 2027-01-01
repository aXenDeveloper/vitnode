import type { ContentContainerContentDisposal } from "@vitnode/api/content/containers/types";

import { FolderOpenIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import React from "react";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { CascaderOption } from "@/components/ui/cascader";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormFieldCollapse } from "@/components/form/common/field-collapse";
import { AutoFormCascader } from "@/components/form/fields/cascader";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import {
  AlertDialogCancel,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { useFormApi } from "@/components/ui/form";

import type { AdminContentContainer } from "./container-request";

import { containerLabel } from "./container-display";
import { ContainerGlyph } from "./container-row";

type DeleteAction = ContentContainerContentDisposal["action"];

interface ContentContainerDeleteFormProps {
  /** Whether other containers are inside it, which share its content's fate. */
  hasNested: boolean;
  /** The collection's own icon, for a container without one. */
  icon?: React.ReactNode;
  /** The container's display name, which the destructive path asks to retype. */
  name: string;
  onSubmit: (content: ContentContainerContentDisposal) => Promise<void>;
  /** Every container its content can move to, in tree order. */
  targets: readonly AdminContentContainer[];
}

/** One whose parent takes nothing starts a branch of its own. */
const targetOptions = (
  targets: readonly AdminContentContainer[],
  icon: React.ReactNode,
): CascaderOption[] => {
  const known = new Set(targets.map(target => target.id));
  const byParent = Map.groupBy(targets, ({ parentId }) =>
    parentId !== null && known.has(parentId) ? parentId : null,
  );
  const below = (parentId: null | number): CascaderOption[] =>
    (byParent.get(parentId) ?? []).map(target => {
      const children = below(target.id);

      return {
        children: children.length > 0 ? children : undefined,
        color: target.tint ?? undefined,
        description: target.description,
        icon: (
          <ContainerGlyph
            className="size-7 text-sm sm:size-7 [&_svg]:size-3.5"
            glyph={target.glyph}
            icon={icon}
            tint={target.tint}
          />
        ),
        label: containerLabel(target),
        value: String(target.id),
      };
    });

  return below(null);
};

const useDeleteAction = (): DeleteAction => {
  const { form } = useFormApi();

  return useSelector(
    form.store,
    state => (state.values as { action: DeleteAction }).action,
  );
};

/** The picked action's own field, folding open as the other one folds away. */
const ActionField = ({
  action,
  children,
}: {
  action: DeleteAction;
  children: React.ReactNode;
}) => (
  <AutoFormFieldCollapse open={useDeleteAction() === action} spacing="tab">
    {children}
  </AutoFormFieldCollapse>
);

const DeleteActions = () => {
  const t = useTranslations("core.containers.delete");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const action = useDeleteAction();

  return (
    <AlertDialogFooter>
      <AlertDialogCancel disabled={isSubmitting}>
        {t("cancel")}
      </AlertDialogCancel>
      <AutoFormSubmitButton variant="destructive">
        {action === "move" ? (
          <>
            <FolderOpenIcon aria-hidden="true" weight="duotone" />
            {t("content.submitMove")}
          </>
        ) : (
          <>
            <TrashIcon aria-hidden="true" weight="duotone" />
            {t("content.submitDelete")}
          </>
        )}
      </AutoFormSubmitButton>
    </AlertDialogFooter>
  );
};

/**
 * Asks what happens to what a container holds before it is deleted: move it to
 * another container, or delete it too after retyping the container's name.
 * Moving is the default whenever there is somewhere to move to.
 */
export const ContentContainerDeleteForm = ({
  hasNested,
  icon,
  name,
  onSubmit,
  targets,
}: ContentContainerDeleteFormProps) => {
  const t = useTranslations("core.containers.delete.content");
  const options = React.useMemo(
    () => targetOptions(targets, icon),
    [icon, targets],
  );
  const canMove = targets.length > 0;
  const formSchema = z
    .object({
      action: z.enum(["move", "delete"]).default(canMove ? "move" : "delete"),
      targetId: z.string().default(""),
      confirmName: z.string().default(""),
    })
    .superRefine((values, ctx) => {
      if (values.action === "move" && values.targetId === "") {
        ctx.addIssue({
          code: "custom",
          message: t("targetRequired"),
          path: ["targetId"],
        });
      }
      if (values.action === "delete" && values.confirmName.trim() !== name) {
        ctx.addIssue({
          code: "custom",
          message: t("confirmNameInvalid"),
          path: ["confirmName"],
        });
      }
    });

  return (
    <AutoForm
      fields={[
        {
          id: "action",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("action")}
              labels={[
                {
                  value: "move",
                  label: t("move"),
                  description: t(
                    canMove
                      ? hasNested
                        ? "moveNestedDesc"
                        : "moveDesc"
                      : "noTargets",
                  ),
                  disabled: !canMove,
                },
                {
                  value: "delete",
                  label: t("delete"),
                  description: t(
                    hasNested ? "deleteNestedDesc" : "deleteDesc",
                    { name },
                  ),
                },
              ]}
              variant="blocks"
            />
          ),
        },
        {
          id: "targetId",
          component: props => (
            <AutoFormCascader
              {...props}
              // As tall empty as with a container under its parent's name.
              className="*:min-h-14.5 md:*:min-h-13.5"
              display="stacked"
              label={t("target")}
              options={options}
              otherProps={{ ...props.otherProps, isOptional: false }}
              placeholder={t("targetPlaceholder")}
              searchable
              selectableBranches
              showClear={false}
            />
          ),
        },
        {
          id: "confirmName",
          component: props => (
            <AutoFormInput
              {...props}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              label={
                <span>
                  {t.rich("confirmName", {
                    name,
                    b: chunks => (
                      <strong className="font-semibold wrap-break-word">
                        {chunks}
                      </strong>
                    ),
                  })}
                </span>
              }
              spellCheck={false}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <div className="flex flex-col gap-6">
          {rendered.action}
          <ActionField action="move">{rendered.targetId}</ActionField>
          <ActionField action="delete">{rendered.confirmName}</ActionField>
          <DeleteActions />
        </div>
      )}
      onSubmit={async values => {
        await onSubmit(
          values.action === "move"
            ? { action: "move", targetId: Number(values.targetId) }
            : { action: "delete" },
        );
      }}
    />
  );
};
