import type { ContentId } from "@vitnode/api/content/ids";
import type { AnyContentTypeDefinition } from "@vitnode/api/content/types";

import { FolderOpenIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { ContentApiTarget } from "@/views/admin/views/content/content-request";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import {
  contentOptionValueToId,
  projectFormField,
  referenceOptionSchema,
} from "@/content/admin/spec";
import { contentNounArgs } from "@/views/admin/views/content/content-labels";
import { loadContentOptionsInBrowser } from "@/views/admin/views/content/form/mutations-api";
import { ContentField } from "@/views/admin/views/content/lib/field-component";

export interface ContentMoveFormProps {
  definition: AnyContentTypeDefinition;
  /** The `move.field` label, as this administrator reads it. */
  fieldLabel: string;
  /** Where a single record is filed now, to start the picker there. */
  initial?: ContentId;
  /** Resolves `true` once the move landed, which closes the dialog. */
  onMove: (to: ContentId) => Promise<boolean>;
  onSaved: () => void;
  target: ContentApiTarget;
}

/**
 * The destination picker of the Move action: the forum tree for a container
 * field, a searchable list of records for a relation (a blog category).
 */
export const ContentMoveForm = ({
  definition,
  fieldLabel,
  initial,
  onMove,
  onSaved,
  target,
}: ContentMoveFormProps) => {
  const t = useTranslations("core.content.move");
  const name = definition.move.field ?? "";
  const descriptor = definition.fields[name];
  const spec = React.useMemo(
    () =>
      descriptor
        ? {
            ...projectFormField(
              name,
              descriptor,
              () => "",
              () => fieldLabel,
            ),
            // One destination, whatever the field holds: a record in several
            // categories ends up in exactly the one it is moved to.
            multiple: false,
            nullable: false,
            required: true,
          }
        : null,
    [descriptor, fieldLabel, name],
  );
  const loadOptions = React.useCallback(
    async ({
      field,
      ids,
      search,
    }: {
      field: string;
      ids?: ContentId[];
      search: string;
    }) => await loadContentOptionsInBrowser(target, field, search, ids),
    [target],
  );

  if (!spec) return null;

  const container = spec.kind === "container";
  const formSchema = z
    .object({
      to: container
        ? z
            .number()
            .int()
            .positive()
            .nullable()
            .default(typeof initial === "number" ? initial : null)
        : referenceOptionSchema.nullable().default(null),
    })
    .superRefine((values, ctx) => {
      if (values.to === null) {
        ctx.addIssue({ code: "custom", message: t("required"), path: ["to"] });
      }
    });

  return (
    <AutoForm
      fields={[
        {
          id: "to",
          component: props => (
            <ContentField loadOptions={loadOptions} spec={spec} {...props} />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">{rendered.to}</div>
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="ghost">
                  {t("cancel")}
                </Button>
              }
            />
            <AutoFormSubmitButton>
              <FolderOpenIcon aria-hidden="true" weight="duotone" />
              {t("confirm", { field: contentNounArgs(fieldLabel).noun })}
            </AutoFormSubmitButton>
          </DialogFooter>
        </div>
      )}
      onSubmit={async values => {
        const value: unknown = values.to;
        const to =
          typeof value === "number"
            ? value
            : value && typeof value === "object" && "value" in value
              ? contentOptionValueToId(spec, String(value.value))
              : null;
        if (to === null) return;

        if (await onMove(to)) onSaved();
      }}
    />
  );
};
