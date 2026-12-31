import type { ContentContainerContentDisposal } from "@vitnode/api/content/containers/types";

import { FolderOpenIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import {
  AlertDialogCancel,
  AlertDialogFooter,
} from "@/components/ui/alert-dialog";
import { useFormApi } from "@/components/ui/form";

import type { ContainerSelectOption } from "./container-select";

import { AutoFormContainerSelect } from "./container-select";

type DeleteAction = ContentContainerContentDisposal["action"];

interface ContentContainerDeleteFormProps {
  /** The container's display name, which the destructive path asks to retype. */
  name: string;
  onSubmit: (content: ContentContainerContentDisposal) => Promise<void>;
  /** Every other container that can hold content, in tree order. */
  targets: readonly ContainerSelectOption[];
}

const DeleteActions = () => {
  const t = useTranslations("core.containers.delete");
  const { form } = useFormApi();
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);
  const action = useSelector(
    form.store,
    state => (state.values as { action: DeleteAction }).action,
  );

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
 * Asks what happens to the content of a container before it is deleted: move
 * it to another container, or delete it too after retyping the container's
 * name. Moving is the default whenever there is somewhere to move to.
 */
export const ContentContainerDeleteForm = ({
  name,
  onSubmit,
  targets,
}: ContentContainerDeleteFormProps) => {
  const t = useTranslations("core.containers.delete.content");
  const canMove = targets.length > 0;
  const formSchema = z
    .object({
      action: z.enum(["move", "delete"]).default(canMove ? "move" : "delete"),
      targetId: z.number().int().positive().nullable().default(null),
      confirmName: z.string().default(""),
    })
    .superRefine((values, ctx) => {
      if (values.action === "move" && values.targetId === null) {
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
                  description: canMove ? t("moveDesc") : t("noTargets"),
                  disabled: !canMove,
                },
                {
                  value: "delete",
                  label: t("delete"),
                  description: t("deleteDesc", { name }),
                },
              ]}
              variant="blocks"
            />
          ),
        },
        {
          id: "targetId",
          hidden: values => values.action !== "move",
          component: props => (
            <AutoFormContainerSelect
              {...props}
              label={t("target")}
              options={targets}
            />
          ),
        },
        {
          id: "confirmName",
          hidden: values => values.action !== "delete",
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
          <div className="flex flex-col gap-4">
            {rendered.action}
            {rendered.targetId}
            {rendered.confirmName}
          </div>
          <DeleteActions />
        </div>
      )}
      onSubmit={async values => {
        await onSubmit(
          values.action === "move" && values.targetId !== null
            ? { action: "move", targetId: values.targetId }
            : { action: "delete" },
        );
      }}
    />
  );
};
