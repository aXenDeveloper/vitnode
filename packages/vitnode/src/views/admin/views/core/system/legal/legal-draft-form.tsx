import type {
  LegalDocumentKind,
  LegalTermsAction,
  LegalTranslation,
} from "@vitnode/api/lib/legal";

import {
  CalendarDotsIcon,
  FileTextIcon,
  FloppyDiskIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import { LEGAL_LIMITS, legalDraftIssues } from "@vitnode/api/lib/legal";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { RichTextDocument } from "@/components/rich-text";
import type { PageTitleBack } from "@/components/ui/page-title";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormStickyHeader } from "@/components/form/auto-form-sticky-header";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormEditor } from "@/components/form/fields/editor";
import { AutoFormInput } from "@/components/form/fields/input";
import { MultiLangLanguageContext } from "@/components/form/fields/multi-lang-language";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useLanguages } from "@/components/languages-provider";
import { isRichTextEmpty } from "@/components/rich-text";
import { useFormApi } from "@/components/ui/form";
import {
  Frame,
  FrameAction,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { PageTitle } from "@/components/ui/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  adminErrorBodyOf,
  isAdminMutationError,
} from "@/views/admin/views/core/shared/admin-mutation";

import { saveAdminLegalDraft } from "./legal-admin-query";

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

type LanguageStatus = "complete" | "empty" | "missing";

const DOT: Record<LanguageStatus, string> = {
  complete: "bg-success",
  empty: "bg-muted-foreground/30",
  missing: "bg-warn",
};

/** A titled `Frame` of the editor: icon, title, description and an action. */
const EditorFrame = ({
  action,
  children,
  description,
  icon: Icon,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  description?: React.ReactNode;
  icon: React.ElementType<{
    "aria-hidden"?: boolean;
    className?: string;
    weight?: "duotone";
  }>;
  title: React.ReactNode;
}) => {
  const titleId = React.useId();

  return (
    <Frame aria-labelledby={titleId} className="w-full" render={<section />}>
      <FrameHeader>
        <FrameTitle
          className="flex items-center gap-2"
          id={titleId}
          render={<h2 />}
        >
          <Icon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
            weight="duotone"
          />
          {title}
        </FrameTitle>
        {description ? (
          <FrameDescription>{description}</FrameDescription>
        ) : null}
        {action ? <FrameAction>{action}</FrameAction> : null}
      </FrameHeader>
      <FramePanel>
        <div className="flex flex-col gap-6 p-4 sm:p-6">{children}</div>
      </FramePanel>
    </Frame>
  );
};

/**
 * One tab per language for every field at once, the default language first;
 * each other language has a dot: complete, missing something, or empty.
 */
const LegalLanguageTabs = ({
  defaultLanguageCode,
  kind,
  onChange,
  value,
}: {
  defaultLanguageCode: string;
  kind: LegalDocumentKind;
  onChange: (code: string) => void;
  value: string;
}) => {
  const t = useTranslations("admin.system.legal.editor");
  const languages = useLanguages().filter(item => item.enabled !== false);
  const { form } = useFormApi();
  const values = useSelector(form.store, state => state.values);
  if (languages.length < 2) return null;

  const translations = legalTranslationsOf(values as LegalDraftFormValues);
  const issues = legalDraftIssues(translations, { defaultLanguageCode, kind });
  const statusOf = (code: string): LanguageStatus =>
    !translations.some(item => item.languageCode === code)
      ? "empty"
      : issues.some(issue => issue.languageCode === code)
        ? "missing"
        : "complete";
  const ordered = [
    ...languages.filter(item => item.code === defaultLanguageCode),
    ...languages.filter(item => item.code !== defaultLanguageCode),
  ];

  return (
    <Tabs
      onValueChange={next => {
        onChange(next as string);
      }}
      value={value}
    >
      <TabsList
        aria-label={t("languages")}
        className="max-w-full overflow-x-auto"
      >
        {ordered.map(language => {
          const status = statusOf(language.code);

          return (
            <TabsTrigger key={language.code} value={language.code}>
              <span
                aria-hidden="true"
                className={cn("size-1.5 shrink-0 rounded-full", DOT[status])}
              />
              {language.name}
              {language.code === defaultLanguageCode ? (
                <span className="text-muted-foreground text-xs font-normal">
                  {t("default_language")}
                </span>
              ) : null}
              <span className="sr-only">{t(`language_status.${status}`)}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
};

/** "Written in English. Revision 5." and, once something changed, "Unsaved changes". */
const DocumentDescription = ({
  language,
  revision,
}: {
  language: string;
  revision: number;
}) => {
  const t = useTranslations("admin.system.legal.editor");
  const tLegal = useTranslations("admin.system.legal");
  const name =
    useLanguages().find(item => item.code === language)?.name ?? language;
  const { form } = useFormApi();
  const isDirty = useSelector(form.store, state => !state.isDefaultValue);

  return (
    <>
      {t("written_in", { language: name })}{" "}
      <span className="tabular-nums">
        {tLegal("draft_revision", { revision })}.
      </span>
      {isDirty ? (
        <span className="text-foreground"> {t("unsaved_changes")}</span>
      ) : null}
    </>
  );
};

/**
 * The draft editor: title, summary, acceptance label (Terms) and text per
 * language, the effective date and, for the Terms, whether acceptance is
 * required. Saves against the revision it was loaded at; someone else's save
 * in between answers `STALE_DRAFT` and nothing is overwritten.
 */
export const LegalDraftForm = ({
  actions,
  announce,
  back,
  defaultLanguageCode,
  documentAction,
  kind,
  onSaved,
  onStale,
  revision,
  seed,
  stickyActions,
  title,
}: {
  /** Header actions before "Save draft", e.g. a preview button. */
  actions?: React.ReactNode;
  /** The header's last action, after "Save draft": announcing. */
  announce?: React.ReactNode;
  back: PageTitleBack;
  /** Listed first in the language tabs and marked as the default. */
  defaultLanguageCode: string;
  /** In the Document frame's corner, e.g. "Start from…". */
  documentAction?: React.ReactNode;
  kind: LegalDocumentKind;
  /** After a save, with the new revision and the state that was saved. */
  onSaved: (revision: number, saved: LegalDraftSeed) => Promise<void> | void;
  onStale: () => Promise<void> | void;
  revision: number;
  seed: LegalDraftSeed;
  /** Actions in the sticky bar before "Save draft", e.g. a preview button. */
  stickyActions?: React.ReactNode;
  title: string;
}) => {
  const t = useTranslations("admin.system.legal");
  const formSchema = createSchema(seed);
  const [language, setLanguage] = React.useState(defaultLanguageCode);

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

    const code = adminErrorBodyOf(result.error.message)?.code;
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
              label={t("fields.summary")}
              multiLang
              tip={t("fields.summary_desc")}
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
              label={t("fields.effective_at")}
              tip={t("fields.effective_at_desc")}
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
                        label: t("fields.terms_action_require"),
                        tip: t("fields.terms_action_require_desc"),
                        value: "require",
                      },
                      {
                        label: t("fields.terms_action_inform"),
                        tip: t("fields.terms_action_inform_desc"),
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
      layout={fields => (
        // No gap: the page title's margin spaces it, so the zero-height
        // sticky bar adds no space while hidden.
        <div className="@container/legal-editor flex flex-col">
          <PageTitle back={back} desc={t("editor.desc")} h1={title}>
            <LegalLanguageTabs
              defaultLanguageCode={defaultLanguageCode}
              kind={kind}
              onChange={setLanguage}
              value={language}
            />
            {actions}
            <AutoFormSubmitButton variant="outline">
              <FloppyDiskIcon aria-hidden="true" weight="duotone" />
              {t("editor.save")}
            </AutoFormSubmitButton>
            {announce}
          </PageTitle>
          <AutoFormStickyHeader
            actions={stickyActions}
            submit={
              <>
                <FloppyDiskIcon aria-hidden="true" weight="duotone" />
                {t("editor.save")}
              </>
            }
            trailing={announce}
          >
            <LegalLanguageTabs
              defaultLanguageCode={defaultLanguageCode}
              kind={kind}
              onChange={setLanguage}
              value={language}
            />
          </AutoFormStickyHeader>

          <div className="grid grid-cols-1 items-start gap-6 @4xl/legal-editor:grid-cols-[minmax(0,1fr)_20rem]">
            {/* Every translated field shows the language picked in the header. */}
            <MultiLangLanguageContext value={language}>
              <EditorFrame
                action={documentAction}
                description={
                  <DocumentDescription
                    language={language}
                    revision={revision}
                  />
                }
                icon={FileTextIcon}
                title={t("editor.document")}
              >
                {fields.title}
                {fields.summary}
                {fields.acceptanceLabel}
                <hr className="border-border" />
                {fields.body}
              </EditorFrame>
            </MultiLangLanguageContext>

            <aside className="flex min-w-0 flex-col gap-4 @4xl/legal-editor:sticky @4xl/legal-editor:top-20">
              <EditorFrame
                icon={CalendarDotsIcon}
                title={t("editor.publishing")}
              >
                {fields.effectiveAt}
                {fields.termsAction}
              </EditorFrame>
            </aside>
          </div>
        </div>
      )}
      onSubmit={onSubmit}
    />
  );
};
