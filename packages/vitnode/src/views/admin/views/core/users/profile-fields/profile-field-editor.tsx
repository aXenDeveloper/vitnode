import type {
  ProfileFieldAudience,
  ProfileFieldCategory,
  profileFieldCreateInputSchema,
  ProfileFieldType,
  profileFieldUpdateInputSchema,
} from "@vitnode/api/lib/profile-fields/contract";

import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import {
  isProfileFieldDate,
  PROFILE_FIELD_AUDIENCES,
  PROFILE_FIELD_EDITORS,
  PROFILE_FIELD_KEY_NAMESPACE,
  PROFILE_FIELD_LIMITS,
  PROFILE_FIELD_TYPES,
  profileFieldKeyProblem,
} from "@vitnode/api/lib/profile-fields/contract";
import { isChoiceProfileField } from "@vitnode/api/lib/profile-fields/definitions";
import { widensProfileFieldAudience } from "@vitnode/api/lib/profile-fields/policy";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

import { AutoForm, setFormFieldError } from "@/components/form/auto-form";
import { AutoFormCheckbox } from "@/components/form/fields/checkbox";
import { AutoFormDatePicker } from "@/components/form/fields/date-picker";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRoles } from "@/components/form/fields/input-roles";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { DialogClose } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";
import { InputGroupAddon, InputGroupText } from "@/components/ui/input-group";
import { useLastPresent } from "@/hooks/use-last-present";
import { adminErrorCodeOf } from "@/views/admin/views/core/shared/admin-mutation";
import { resolveProfileFieldText } from "@/views/profile-fields/profile-fields-query";

import type { DraftProfileFieldOption } from "./profile-field-options";
import type { AdminProfileField } from "./profile-fields-query";

import {
  draftOptionKey,
  ProfileFieldOptionsEditor,
} from "./profile-field-options";
import { ProfileFieldPreview } from "./profile-field-preview";
import { ProfileFieldTypePicker } from "./profile-field-type";

/** The body the editor sends: create input, or update input with `id`. */
export type ProfileFieldEditorSave = (
  args:
    | { body: z.output<typeof profileFieldCreateInputSchema>; id?: undefined }
    | { body: z.output<typeof profileFieldUpdateInputSchema>; id: number },
) => Promise<AdminMutationResult<unknown>>;

export interface ProfileFieldEditorProps {
  categories: ProfileFieldCategory[];
  categoryId: number;
  field?: AdminProfileField;
  onSave: ProfileFieldEditorSave;
  onSaved: () => void;
  searchRoles: AdminRoleSearch;
}

const draftOptionSchema = z.object({
  archived: z.boolean(),
  id: z.string().optional(),
  key: z.string(),
  label: multiLangValueSchema({
    maxLength: PROFILE_FIELD_LIMITS.optionLabelMaxLength,
  }),
});

/** Types a field may switch to: anything while unused, then only text → multiline. */
const allowedTypes = (field?: AdminProfileField): ProfileFieldType[] => {
  if (!field || field.answers === 0) return [...PROFILE_FIELD_TYPES];
  if (field.type === "text") return ["text", "textarea"];

  return [field.type];
};

const EDITOR_ERRORS = [
  "category_missing",
  "invalid_key",
  "reserved_key",
  "key_taken",
  "options_required",
  "duplicate_option",
  "option_in_use",
  "type_in_use",
  "limit_reached",
  "confirm_widen",
  "archived",
  "invalid_range",
  "max_length_too_large",
  "not_found",
] as const;
type EditorError = (typeof EDITOR_ERRORS)[number];
const isEditorError = (code: string): code is EditorError =>
  (EDITOR_ERRORS as readonly string[]).includes(code);
const KEY_ERRORS = new Set<EditorError>([
  "invalid_key",
  "key_taken",
  "reserved_key",
]);
const OPTION_ERRORS = new Set<EditorError>([
  "duplicate_option",
  "option_in_use",
  "options_required",
]);

const AudienceHint = () => {
  const t = useTranslations("admin.profile_fields.form.audience_desc");
  const { form } = useFormApi();
  const audience = useSelector(
    form.store,
    state => state.values.audience,
  ) as ProfileFieldAudience;
  return (
    <p className="text-muted-foreground pt-2 text-sm leading-relaxed text-pretty">
      {t(audience)}
    </p>
  );
};

const LivePreview = () => {
  const { form } = useFormApi();
  const values = useSelector(form.store, state => state.values) as {
    audience: ProfileFieldAudience;
    editableBy: "member" | "staff";
    enabled: boolean;
    label: { languageCode: string; value: string }[];
    options: DraftProfileFieldOption[];
    required: boolean;
    type: ProfileFieldType;
  };

  return (
    <ProfileFieldPreview
      audience={values.audience}
      editableBy={values.editableBy}
      enabled={values.enabled}
      label={values.label}
      options={values.options}
      required={values.required}
      type={values.type}
    />
  );
};

// Custom AutoForm layouts omit hidden fields. Retain the outgoing control
// until its panel finishes closing, then let Collapsible unmount it.
const ConditionalField = ({ children }: { children: React.ReactNode }) => {
  const content = useLastPresent(children ?? null);
  return (
    <Collapsible open={children != null}>
      <CollapsibleContent className="ease-fluid -mx-1 h-(--collapsible-panel-height) overflow-hidden px-1 transition-[height,opacity] duration-200 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
        <div className="pt-4">{content}</div>
      </CollapsibleContent>
    </Collapsible>
  );
};

const switchClassName =
  "border-0 [&>div]:flex-row-reverse [&>div]:py-1.5 [&>div]:ps-0 [&>div]:pe-3 [&_label]:text-sm";
const radioClassName =
  "gap-2 sm:grid-cols-2 [&>label]:rounded-xl [&>label>div]:flex-row-reverse [&>label>div]:items-center [&>label>div]:gap-2 [&>label>div]:p-2.5";

const EditorFooter = ({ submitLabel }: { submitLabel: string }) => {
  const t = useTranslations("core.global");
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);
  const isSubmitting = useSelector(form.store, state => state.isSubmitting);

  return (
    <div className="bg-popover text-popover-foreground flex shrink-0 items-center justify-between gap-3 border-t p-4 pb-[max(--spacing(4),env(safe-area-inset-bottom))] sm:px-5">
      <p
        aria-live="polite"
        className="text-muted-foreground text-sm max-sm:sr-only"
      >
        {isDirty ? t("unsaved_changes") : null}
      </p>
      <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between [&_button]:rounded-xl">
        <DialogClose
          render={
            <Button disabled={isSubmitting} type="button" variant="ghost">
              {t("cancel")}
            </Button>
          }
        />
        <Button disabled={!isDirty} isLoading={isSubmitting} type="submit">
          <FloppyDiskIcon aria-hidden weight="duotone" />
          {submitLabel}
        </Button>
      </div>
    </div>
  );
};

const buildEditorSchema = ({
  categories,
  categoryId,
  field,
  requiredMessage,
  t,
  types,
}: {
  categories: ProfileFieldCategory[];
  categoryId: number;
  field?: AdminProfileField;
  requiredMessage: string;
  t: ReturnType<typeof useTranslations<"admin.profile_fields.form">>;
  types: ProfileFieldType[];
}) => {
  const settings = field?.settings;
  const originalAudience = field?.audience;

  return z
    .object({
      categoryId: z
        .enum(categories.map(item => String(item.id)))
        .default(String(categoryId)),
      label: multiLangValueSchema({
        maxLength: PROFILE_FIELD_LIMITS.labelMaxLength,
        minLength: 1,
      })
        .min(1, { message: requiredMessage })
        .default(field?.label ?? []),
      key: z
        .string()
        .default("")
        .refine(
          value => field !== undefined || !profileFieldKeyProblem(value),
          { message: t("key_invalid") },
        ),
      type: z
        .enum(types as [ProfileFieldType, ...ProfileFieldType[]])
        .default(field?.type ?? "text"),
      description: multiLangValueSchema({
        maxLength: PROFILE_FIELD_LIMITS.descriptionMaxLength,
      }).default(field?.description ?? []),
      audience: z
        .enum(PROFILE_FIELD_AUDIENCES)
        .default(field?.audience ?? "owner"),
      editableBy: z
        .enum(PROFILE_FIELD_EDITORS)
        .default(field?.editableBy ?? "member"),
      required: z.boolean().default(field?.required ?? false),
      enabled: z.boolean().default((field?.status ?? "active") === "active"),
      roleIds: z.array(z.number().int()).default(field?.roleIds ?? []),
      maxLength: z
        .number()
        .int()
        .min(1)
        .max(PROFILE_FIELD_LIMITS.textareaMaxLength)
        .nullable()
        .default(settings?.maxLength ?? null),
      minValue: z
        .number()
        .int()
        .nullable()
        .default(settings?.minValue ?? null),
      maxValue: z
        .number()
        .int()
        .nullable()
        .default(settings?.maxValue ?? null),
      minDate: z.string().default(settings?.minDate ?? ""),
      maxDate: z.string().default(settings?.maxDate ?? ""),
      maxSelections: z
        .number()
        .int()
        .min(1)
        .max(PROFILE_FIELD_LIMITS.maxOptions)
        .nullable()
        .default(settings?.maxSelections ?? null),
      options: z.array(draftOptionSchema).default(
        (settings?.options ?? []).map(option => ({
          ...option,
          key: draftOptionKey(),
        })),
      ),
      confirmWiden: z.boolean().default(false),
    })
    .superRefine((values, context) => {
      const { options } = values;
      if (isChoiceProfileField(values.type)) {
        if (!options.some(option => !option.archived)) {
          context.addIssue({
            code: "custom",
            message: t("options_required"),
            path: ["options"],
          });
        }
        if (
          options.some(
            option => !option.label.some(item => item.value.trim() !== ""),
          )
        ) {
          context.addIssue({
            code: "custom",
            message: t("option_label_required"),
            path: ["options"],
          });
        }
      }
      for (const [name, value] of [
        ["minDate", values.minDate],
        ["maxDate", values.maxDate],
      ] as const) {
        if (value && !isProfileFieldDate(value)) {
          context.addIssue({
            code: "custom",
            message: t("date_invalid"),
            path: [name],
          });
        }
      }
      if (
        originalAudience &&
        widensProfileFieldAudience(originalAudience, values.audience) &&
        !values.confirmWiden
      ) {
        context.addIssue({
          code: "custom",
          message: t("confirm_widen_required"),
          path: ["confirmWiden"],
        });
      }
    });
};

type EditorFormValues = z.output<ReturnType<typeof buildEditorSchema>>;

const toEditorPayload = (
  values: EditorFormValues,
  field?: AdminProfileField,
) => {
  const options = values.options.map(option => ({
    archived: option.archived,
    label: option.label.filter(item => item.value.trim() !== ""),
    ...(option.id ? { id: option.id } : {}),
  }));
  const base = {
    audience: values.audience,
    categoryId: Number(values.categoryId),
    description: values.description.filter(item => item.value.trim() !== ""),
    editableBy: values.editableBy,
    label: values.label.filter(item => item.value.trim() !== ""),
    required: values.required,
    roleIds: values.roleIds,
    settings: {
      maxDate: values.maxDate || null,
      maxLength: values.maxLength ?? undefined,
      maxSelections: values.maxSelections ?? undefined,
      maxValue: values.maxValue,
      minDate: values.minDate || null,
      minValue: values.minValue,
      options,
    },
    status: values.enabled ? ("active" as const) : ("disabled" as const),
    type: values.type,
  };

  return field
    ? {
        body: { ...base, confirmWiden: values.confirmWiden },
        id: field.id,
      }
    : { body: { ...base, key: values.key } };
};

const reportEditorError = (
  message: string | undefined,
  form: Parameters<AutoFormOnSubmit<ReturnType<typeof buildEditorSchema>>>[1],
  t: ReturnType<typeof useTranslations<"admin.profile_fields.form">>,
) => {
  const code = adminErrorCodeOf(message) ?? "";
  if (isEditorError(code) && KEY_ERRORS.has(code)) {
    setFormFieldError(form, "key", t(`errors.${code}`));
  } else if (isEditorError(code) && OPTION_ERRORS.has(code)) {
    setFormFieldError(form, "options", t(`errors.${code}`));
  } else {
    toast.error(t("error"), {
      description: isEditorError(code) ? t(`errors.${code}`) : t("error_desc"),
    });
  }
};

const ProfileFieldEditorLayout = ({
  field,
  headingId,
  rendered,
}: {
  field?: AdminProfileField;
  headingId: string;
  rendered: Record<string, React.ReactNode>;
}) => {
  const t = useTranslations("admin.profile_fields.form");

  return (
    <>
      <div className="grid min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid-cols-[14rem_minmax(0,1fr)] md:overflow-hidden">
        <aside className="bg-muted/35 text-foreground min-w-0 border-b px-2 py-4 sm:px-4 md:overflow-y-auto md:border-e md:border-b-0">
          {rendered.type}
        </aside>
        <div className="min-w-0 p-5 sm:p-6 md:overflow-y-auto md:overscroll-contain pointer-coarse:[&_input]:text-base [&_textarea]:min-h-16 pointer-coarse:[&_textarea]:text-base">
          <section
            aria-label={t("sections.basics")}
            className="flex flex-col gap-4"
          >
            {rendered.label}
            {field ? (
              <div className="text-muted-foreground flex min-w-0 items-center gap-2 text-sm">
                <span>{t("key")}</span>
                <code className="bg-muted text-foreground rounded-md px-2 py-0.5 text-xs wrap-anywhere">
                  {field.key}
                </code>
              </div>
            ) : (
              rendered.key
            )}
            {rendered.categoryId}
            {rendered.description}
          </section>
          <section aria-label={t("sections.answers")}>
            <ConditionalField>{rendered.options}</ConditionalField>
            <ConditionalField>{rendered.maxSelections}</ConditionalField>
            <ConditionalField>{rendered.maxLength}</ConditionalField>
            <ConditionalField>
              {rendered.minValue && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {rendered.minValue}
                  {rendered.maxValue}
                </div>
              )}
            </ConditionalField>
            <ConditionalField>
              {rendered.minDate && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {rendered.minDate}
                  {rendered.maxDate}
                </div>
              )}
            </ConditionalField>
            <ConditionalField>{rendered.required}</ConditionalField>
          </section>
          <section aria-labelledby={headingId} className="mt-5 border-t pt-5">
            <h3
              className="pb-4 text-base font-semibold text-balance"
              id={headingId}
            >
              {t("sections.visibility")}
            </h3>
            {rendered.audience}
            <AudienceHint />
            <ConditionalField>{rendered.confirmWiden}</ConditionalField>
            <ConditionalField>{rendered.editableBy}</ConditionalField>
            <div className="flex flex-col gap-4 pt-4">
              {rendered.roleIds}
              {rendered.enabled}
            </div>
          </section>
          <LivePreview />
        </div>
      </div>
      <EditorFooter
        submitLabel={field ? t("submit_edit") : t("submit_create")}
      />
    </>
  );
};

/**
 * Creates or edits one custom profile field: labels in every language, type
 * and its validation options, choices, audience, who edits it, eligibility
 * and status, with a live preview of who sees an answer.
 */
export const ProfileFieldEditor = ({
  field,
  categories,
  categoryId,
  onSave,
  onSaved,
  searchRoles,
}: ProfileFieldEditorProps) => {
  const t = useTranslations("admin.profile_fields.form");
  const locale = useLocale();
  const tAudience = useTranslations("core.profile_fields.audience");
  const tErrors = useTranslations("core.global.errors");
  const headingId = React.useId();
  const types = allowedTypes(field);
  const originalAudience = field?.audience;
  const formSchema = buildEditorSchema({
    categories,
    categoryId,
    field,
    requiredMessage: tErrors("field_required"),
    t,
    types,
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const result = await onSave(toEditorPayload(values, field));
    if ("error" in result) {
      reportEditorError(result.error.message, form, t);

      return;
    }

    toast.success(field ? t("updated") : t("created"), {
      description: field ? t("updated_desc") : t("created_desc"),
    });
    onSaved();
  };

  const isChoice = (values: { type?: ProfileFieldType }) =>
    values.type !== undefined && isChoiceProfileField(values.type);

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0 has-[:focus-visible]:**:data-[slot=collapsible-content]:transition-none"
      fields={[
        {
          id: "label",
          component: props => (
            <AutoFormInput {...props} label={t("label")} multiLang />
          ),
        },
        {
          id: "key",
          hidden: () => field !== undefined,
          component: props => (
            <AutoFormInput
              {...props}
              autoComplete="off"
              label={t("key")}
              maxLength={PROFILE_FIELD_LIMITS.keyMaxLength}
              tip={t("key_tip")}
            >
              <InputGroupAddon>
                <InputGroupText>{PROFILE_FIELD_KEY_NAMESPACE}.</InputGroupText>
              </InputGroupAddon>
            </AutoFormInput>
          ),
        },
        {
          id: "type",
          component: props => (
            <ProfileFieldTypePicker {...props} types={types} />
          ),
        },
        {
          id: "categoryId",
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("category")}
              labels={categories.map(item => ({
                label: resolveProfileFieldText(item.label, locale),
                value: String(item.id),
              }))}
            />
          ),
        },
        {
          id: "description",
          component: props => (
            <AutoFormTextarea
              {...props}
              label={t("description")}
              multiLang
              tip={t("description_tip")}
            />
          ),
        },
        {
          id: "options",
          hidden: values => !isChoice(values),
          component: props => (
            <ProfileFieldOptionsEditor {...props} label={t("options.title")} />
          ),
        },
        {
          id: "maxSelections",
          hidden: values => values.type !== "multiselect",
          component: props => (
            <AutoFormNumber {...props} label={t("max_selections")} min={1} />
          ),
        },
        {
          id: "maxLength",
          hidden: values =>
            values.type !== "text" && values.type !== "textarea",
          component: props => (
            <AutoFormNumber
              {...props}
              label={t("max_length")}
              min={1}
              tip={t("max_length_tip", {
                text: PROFILE_FIELD_LIMITS.textMaxLength,
                textarea: PROFILE_FIELD_LIMITS.textareaMaxLength,
              })}
            />
          ),
        },
        {
          id: "minValue",
          hidden: values => values.type !== "integer",
          component: props => (
            <AutoFormNumber {...props} label={t("min_value")} step={1} />
          ),
        },
        {
          id: "maxValue",
          hidden: values => values.type !== "integer",
          component: props => (
            <AutoFormNumber {...props} label={t("max_value")} step={1} />
          ),
        },
        {
          id: "minDate",
          hidden: values => values.type !== "date",
          component: props => (
            <AutoFormDatePicker {...props} label={t("min_date")} />
          ),
        },
        {
          id: "maxDate",
          hidden: values => values.type !== "date",
          component: props => (
            <AutoFormDatePicker {...props} label={t("max_date")} />
          ),
        },
        {
          id: "audience",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              className={radioClassName}
              label={t("audience")}
              labels={PROFILE_FIELD_AUDIENCES.map(value => ({
                label: tAudience(value),
                value,
              }))}
              variant="blocks"
            />
          ),
        },
        {
          id: "confirmWiden",
          hidden: values =>
            !originalAudience ||
            values.audience === undefined ||
            !widensProfileFieldAudience(originalAudience, values.audience),
          component: props => (
            <AutoFormCheckbox
              {...props}
              description={t("confirm_widen_desc")}
              label={t("confirm_widen")}
            />
          ),
        },
        {
          id: "editableBy",
          hidden: values => values.audience === "staff",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              className={radioClassName}
              label={t("editable_by")}
              labels={PROFILE_FIELD_EDITORS.map(value => ({
                label: t(`editors.${value}`),
                value,
              }))}
              variant="blocks"
            />
          ),
        },
        {
          id: "required",
          hidden: values =>
            values.audience === "staff" || values.editableBy === "staff",
          component: props => (
            <AutoFormSwitch
              {...props}
              className={switchClassName}
              label={t("required")}
              tip={t("required_tip")}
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
              placeholder={t("roles_all")}
              search={searchRoles}
              tip={t("roles_tip")}
            />
          ),
        },
        {
          id: "enabled",
          component: props => (
            <AutoFormSwitch
              {...props}
              className={switchClassName}
              label={t("enabled")}
              tip={t("enabled_tip")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={field ? `profile-field-${field.id}` : "profile-field-new"}
      layout={rendered => (
        <ProfileFieldEditorLayout
          field={field}
          headingId={headingId}
          rendered={rendered}
        />
      )}
      onSubmit={onSubmit}
    />
  );
};

export default ProfileFieldEditor;
