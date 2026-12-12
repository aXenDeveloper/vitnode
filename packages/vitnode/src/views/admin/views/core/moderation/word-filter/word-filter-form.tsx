import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import { wordFilterPatternIssue } from "@vitnode/api/lib/moderation/spam/matcher";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSwitch } from "@/components/form/fields/switch";

import type { AdminWordFilter, AdminWordFilterInput } from "./word-filter-api";

export interface WordFilterFormProps {
  filter?: AdminWordFilter;
  onSave: (args: {
    id?: number;
    values: AdminWordFilterInput;
  }) => Promise<AdminMutationResult<{ id: number }>>;
  onSaved: () => void;
}

export const WordFilterForm = ({
  filter,
  onSave,
  onSaved,
}: WordFilterFormProps) => {
  const t = useTranslations("admin.moderation.word_filter");
  const tErrors = useTranslations("core.global.errors");

  const formSchema = z.object({
    pattern: z
      .string()
      .trim()
      .min(1, { message: tErrors("field_required") })
      .max(WORD_FILTER_LIMITS.patternMaxLength)
      .refine(value => wordFilterPatternIssue(value) === null, {
        message: t("form.pattern_invalid", {
          max: WORD_FILTER_LIMITS.maxWildcards,
        }),
      })
      .default(filter?.pattern ?? ""),
    match: z.enum(FILTER_MATCH).default(filter?.match ?? "word"),
    action: z.enum(FILTER_ACTIONS).default(filter?.action ?? "replace"),
    replacement: z
      .string()
      .max(WORD_FILTER_LIMITS.replacementMaxLength)
      .default(filter?.replacement ?? ""),
    applyToProfiles: z.boolean().default(filter?.applyToProfiles ?? true),
    enabled: z.boolean().default(filter?.enabled ?? true),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await onSave({
      id: filter?.id,
      values: {
        ...values,
        replacement:
          values.replacement.trim() === "" ? null : values.replacement,
      },
    });

    if ("error" in result) {
      toast.error(t("form.error"), {
        description:
          result.error.status === 409
            ? result.error.message?.includes("limit_reached")
              ? t("limit", { max: WORD_FILTER_LIMITS.maxFilters })
              : t("form.exists")
            : t("form.error_desc"),
      });

      return;
    }

    toast.success(filter ? t("form.updated") : t("form.created"), {
      description: t(filter ? "form.updated_desc" : "form.created_desc", {
        pattern: values.pattern,
      }),
    });
    onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "pattern",
          component: props => (
            <AutoFormInput
              {...props}
              description={t("form.pattern_desc")}
              label={t("form.pattern")}
            />
          ),
        },
        {
          id: "match",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("form.match")}
              labels={FILTER_MATCH.map(value => ({
                description: t(`match.${value}_desc`),
                label: t(`match.${value}`),
                value,
              }))}
            />
          ),
        },
        {
          id: "action",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={t("form.action")}
              labels={FILTER_ACTIONS.map(value => ({
                description: t(`action.${value}_desc`),
                label: t(`action.${value}`),
                value,
              }))}
            />
          ),
        },
        {
          id: "replacement",
          component: props => (
            <AutoFormInput
              {...props}
              description={t("form.replacement_desc")}
              label={t("form.replacement")}
            />
          ),
        },
        {
          id: "applyToProfiles",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("form.apply_to_profiles_desc")}
              label={t("form.apply_to_profiles")}
            />
          ),
        },
        {
          id: "enabled",
          component: props => (
            <AutoFormSwitch {...props} label={t("form.enabled")} />
          ),
        },
      ]}
      formSchema={formSchema}
      id={filter ? `word-filter-${filter.id}` : "word-filter-new"}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            {rendered.pattern}
            {rendered.match}
            {rendered.action}
            {rendered.replacement}
            {rendered.applyToProfiles}
            {rendered.enabled}
          </div>
          <AutoFormSheetFooter
            submitLabel={
              filter ? t("form.submit_edit") : t("form.submit_create")
            }
          />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default WordFilterForm;
