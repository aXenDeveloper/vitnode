import { useSelector } from "@tanstack/react-form";
import { CONTENT_TAG_LIMITS } from "@vitnode/api/content/tags/normalize";
import { cn } from "cn";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, setFormFieldError } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { useFormApi } from "@/components/ui/form";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminTag } from "./tags-api";

import { createAdminTag, updateAdminTag } from "./tags-api";

/**
 * Opens the role list under "Who can add it" when "Only some roles" is
 * picked, and folds it away again. The field stays mounted, so its roles keep
 * showing while it closes. Carries the column's gap inside, so nothing below
 * jumps when it finishes closing.
 */
const RolesReveal = ({ children }: { children: React.ReactNode }) => {
  const { form } = useFormApi();
  const open = useSelector(
    form.store,
    state => state.values.access === "roles",
  );

  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity,translate] motion-reduce:translate-y-0 motion-reduce:transition-opacity",
        open
          ? "translate-y-0 grid-rows-[1fr] opacity-100 duration-250 ease-[cubic-bezier(0.32,0.72,0,1)]"
          : "-translate-y-1 grid-rows-[0fr] opacity-0 duration-180 ease-[cubic-bezier(0.32,0.72,0,1)]",
      )}
      inert={!open}
    >
      <div className="-mx-1 min-h-0 overflow-hidden px-1">
        <div className="pt-6">{children}</div>
      </div>
    </div>
  );
};

export interface TagFormProps {
  onSaved: () => Promise<void> | void;
  /** The tag to edit; omit to create one. */
  tag?: AdminTag;
}

/**
 * A tag's label, whether it is recommended, and which roles may add it - for
 * a new tag or an existing one. A sheet body.
 */
export const TagForm = ({ onSaved, tag }: TagFormProps) => {
  const t = useTranslations("admin.content.tags.form");
  const formSchema = z
    .object({
      label: z
        .string()
        .trim()
        .min(CONTENT_TAG_LIMITS.labelMinLength, t("label_required"))
        .max(
          CONTENT_TAG_LIMITS.labelMaxLength,
          t("label_max", { max: CONTENT_TAG_LIMITS.labelMaxLength }),
        )
        .default(tag?.label ?? ""),
      recommended: z.boolean().default(tag?.recommended ?? false),
      access: z
        .enum(["everyone", "roles"])
        .default(tag?.roles ? "roles" : "everyone"),
      roleIds: z
        .array(z.number())
        .default(tag?.roles?.map(role => role.id) ?? []),
    })
    .refine(
      values => values.access === "everyone" || values.roleIds.length > 0,
      {
        message: t("roles_required"),
        path: ["roleIds"],
      },
    );

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    { access, label, recommended, roleIds },
    form,
  ) => {
    const input = {
      label,
      recommended,
      roleIds: access === "roles" ? roleIds : null,
    };
    const result = tag
      ? await updateAdminTag(tag.id, input)
      : await createAdminTag(input);
    if ("error" in result) {
      if (result.error.status === 409) {
        setFormFieldError(form, "label", t("duplicate"));

        return;
      }
      toast.error(t("error"), { description: t("error_desc") });

      return;
    }

    const { created, tag: saved } = result.data;
    if (tag) {
      toast.success(t("saved"), {
        description: t("saved_desc", { label: saved.label }),
      });
    } else if (created) {
      toast.success(t("created"), {
        description: t("created_desc", { label: saved.label }),
      });
    } else {
      toast.info(t("exists"), {
        description: t("exists_desc", { label: saved.label }),
      });
    }
    await onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "label",
          component: props => (
            <AutoFormInput
              {...props}
              label={t("label")}
              maxLength={CONTENT_TAG_LIMITS.labelMaxLength}
              tip={t("label_tip", { max: CONTENT_TAG_LIMITS.labelMaxLength })}
            />
          ),
        },
        {
          id: "recommended",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("recommended_desc")}
              label={t("recommended")}
            />
          ),
        },
        {
          id: "access",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("access")}
              labels={[
                {
                  description: t("access_everyone_desc"),
                  label: t("access_everyone"),
                  value: "everyone",
                },
                {
                  description: t("access_roles_desc"),
                  label: t("access_roles"),
                  value: "roles",
                },
              ]}
              tip={t("access_tip")}
            />
          ),
        },
        {
          id: "roleIds",
          component: props => (
            <AutoFormRoles
              {...props}
              label={t("roles")}
              multiple
              placeholder={t("roles_placeholder")}
              search={searchAdminRolesInBrowser}
              selected={tag?.roles ?? []}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={tag ? `tag-${tag.id}` : "tag-new"}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            <div className="flex flex-col gap-2">
              {rendered.label}
              {tag && tag.status !== "pending" ? (
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {t("rename_note", { slug: tag.slug })}
                </p>
              ) : null}
            </div>
            {rendered.recommended}
            <div className="flex flex-col">
              {rendered.access}
              <RolesReveal>{rendered.roleIds}</RolesReveal>
            </div>
          </div>
          <AutoFormSheetFooter
            submitLabel={tag ? t("submit_save") : t("submit_create")}
          />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default TagForm;
