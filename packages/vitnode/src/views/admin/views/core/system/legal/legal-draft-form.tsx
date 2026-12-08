import type {
  LegalDocumentKind,
  LegalTermsAction,
  LegalTranslation,
} from "@vitnode/api/lib/legal";

import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import { LEGAL_LIMITS } from "@vitnode/api/lib/legal";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { RichTextDocument } from "@/components/rich-text";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormEditor } from "@/components/form/fields/editor";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { isRichTextEmpty } from "@/components/rich-text";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";

import { legalAdminErrorCode, saveAdminLegalDraft } from "./legal-admin-query";

/** What the form starts from: the saved draft, or a version loaded into it. */
export interface LegalDraftSeed {
  effectiveAt: null | string;
  sourceVersion: null | number;
  termsAction: LegalTermsAction;
  translations: readonly LegalTranslation[];
}

const documentSchema = z.looseObject({
  content: z.array(z.unknown()).optional(),
  type: z.literal("doc"),
});

const EMPTY_DOCUMENT: RichTextDocument = { content: [], type: "doc" };

const byLanguage = <TValue,>(
  translations: readonly LegalTranslation[],
  pick: (translation: LegalTranslation) => TValue,
) =>
  translations.map(translation => ({
    languageCode: translation.languageCode,
    value: pick(translation),
  }));

const createSchema = (seed: LegalDraftSeed) =>
  z.object({
    title: multiLangValueSchema({ maxLength: LEGAL_LIMITS.titleMax }).default(
      byLanguage(seed.translations, item => item.title),
    ),
    summary: multiLangValueSchema({
      maxLength: LEGAL_LIMITS.summaryMax,
    }).default(byLanguage(seed.translations, item => item.summary)),
    acceptanceLabel: multiLangValueSchema({
      maxLength: LEGAL_LIMITS.acceptanceLabelMax,
    }).default(byLanguage(seed.translations, item => item.acceptanceLabel)),
    body: z
      .array(z.object({ languageCode: z.string(), value: documentSchema }))
      .default(byLanguage(seed.translations, item => ({ ...item.body }))),
    effectiveAt: z.string().nullable().default(seed.effectiveAt),
    termsAction: z.enum(["require", "inform"]).default(seed.termsAction),
  });

type LegalDraftFormSchema = ReturnType<typeof createSchema>;
type LegalDraftFormValues = z.output<LegalDraftFormSchema>;

const textOf = (
  values: { languageCode: string; value: string }[],
  code: string,
) => values.find(item => item.languageCode === code)?.value.trim() ?? "";

/**
 * The form's per-field language values as one translation per language that
 * has anything in it - the shape the draft stores. Pure.
 */
export const legalTranslationsOf = (
  values: LegalDraftFormValues,
): LegalTranslation[] => {
  const codes = new Set<string>();
  for (const list of [values.title, values.summary, values.acceptanceLabel]) {
    for (const item of list)
      if (item.value.trim() !== "") codes.add(item.languageCode);
  }
  for (const item of values.body) {
    if (!isRichTextEmpty(item.value as RichTextDocument))
      codes.add(item.languageCode);
  }

  return [...codes].sort().map(languageCode => ({
    acceptanceLabel: textOf(values.acceptanceLabel, languageCode),
    body:
      (values.body.find(item => item.languageCode === languageCode)?.value as
        | RichTextDocument
        | undefined) ?? EMPTY_DOCUMENT,
    languageCode,
    summary: textOf(values.summary, languageCode),
    title: textOf(values.title, languageCode),
  }));
};

/**
 * The draft editor: title, summary, acceptance label (Terms) and text per
 * language, the effective date and, for the Terms, whether acceptance is
 * required. Saves against the revision it was loaded at; someone else's save
 * in between answers `STALE_DRAFT` and nothing is overwritten.
 */
export const LegalDraftForm = ({
  kind,
  onSaved,
  onStale,
  revision,
  seed,
}: {
  kind: LegalDocumentKind;
  /** After a save, with the new revision and the state that was saved. */
  onSaved: (revision: number, saved: LegalDraftSeed) => Promise<void> | void;
  onStale: () => Promise<void> | void;
  revision: number;
  seed: LegalDraftSeed;
}) => {
  const t = useTranslations("admin.system.legal");
  const formSchema = createSchema(seed);

  const onSubmit: AutoFormOnSubmit<LegalDraftFormSchema> = async (
    values,
    form,
  ) => {
    const translations = legalTranslationsOf(values);
    const saved: LegalDraftSeed = {
      effectiveAt: values.effectiveAt,
      sourceVersion: seed.sourceVersion,
      termsAction: kind === "terms" ? values.termsAction : "inform",
      translations,
    };
    const result = await saveAdminLegalDraft(kind, {
      ...saved,
      revision,
      translations,
    });

    if (!isAdminMutationError(result)) {
      toast.success(t("editor.saved_title"), {
        description: t("editor.saved_desc", { revision: result.data.revision }),
      });
      // The saved values are the new baseline: nothing is unsaved any more,
      // and the parent's seed follows so re-renders keep them.
      form.reset(values);
      await onSaved(result.data.revision, saved);

      return;
    }

    const code = legalAdminErrorCode(result.error.message);
    if (code === "STALE_DRAFT") {
      toast.error(t("editor.stale_title"), {
        action: {
          label: t("editor.reload"),
          onClick: () => void onStale(),
        },
        description: t("editor.stale_desc"),
        duration: Infinity,
      });

      return;
    }
    if (code === "EFFECTIVE_AT_IN_PAST") {
      toast.error(t("editor.past_title"), {
        description: t("editor.past_desc"),
      });

      return;
    }
    toast.error(t("editor.error_title"), {
      description: t("editor.error_desc"),
    });
  };

  return (
    <AutoForm
      fields={[
        {
          id: "title",
          component: props => (
            <AutoFormInput {...props} label={t("fields.title")} multiLang />
          ),
        },
        {
          id: "summary",
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("fields.summary_desc")}
              label={t("fields.summary")}
              multiLang
            />
          ),
        },
        ...(kind === "terms"
          ? [
              {
                id: "acceptanceLabel" as const,
                component: (
                  props: React.ComponentProps<typeof AutoFormInput>,
                ) => (
                  <AutoFormInput
                    {...props}
                    description={t("fields.acceptance_label_desc")}
                    label={t("fields.acceptance_label")}
                    multiLang
                  />
                ),
              },
            ]
          : []),
        {
          id: "body",
          component: props => (
            <AutoFormEditor
              {...props}
              className="min-h-64"
              format="json"
              label={t("fields.body")}
              mentions={false}
              multiLang
            />
          ),
        },
        {
          id: "effectiveAt",
          component: props => (
            <AutoFormDateTime
              {...props}
              description={t("fields.effective_at_desc")}
              label={t("fields.effective_at")}
            />
          ),
        },
        ...(kind === "terms"
          ? [
              {
                id: "termsAction" as const,
                component: (
                  props: React.ComponentProps<typeof AutoFormRadioGroup>,
                ) => (
                  <AutoFormRadioGroup
                    {...props}
                    label={t("fields.terms_action")}
                    labels={[
                      {
                        description: t("fields.terms_action_require_desc"),
                        label: t("fields.terms_action_require"),
                        value: "require",
                      },
                      {
                        description: t("fields.terms_action_inform_desc"),
                        label: t("fields.terms_action_inform"),
                        value: "inform",
                      },
                    ]}
                    variant="blocks"
                  />
                ),
              },
            ]
          : []),
      ]}
      formSchema={formSchema}
      onSubmit={onSubmit}
      stickyFooter
      submitButtonProps={{ children: t("editor.save") }}
    />
  );
};
