import type { ContentId } from "@vitnode/core/content";
import type { RichTextDocument } from "@vitnode/core/content/rich-text";

import { SparkleIcon } from "@phosphor-icons/react/ssr";
import { useEditorConfig } from "@vitnode/core/components/editor-provider";
import { useLanguages } from "@vitnode/core/components/languages-provider";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@vitnode/core/components/ui/sheet";
import {
  ContentFormField,
  useContentForm,
  useContentFormValues,
  useContentLive,
  useContentRichTextReplace,
  useSetContentFormValue,
  useTranslationFreshness,
} from "@vitnode/core/content/admin-form";
import { slugify } from "@vitnode/core/content/slug";
import {
  getLangValue,
  upsertLangValue,
} from "@vitnode/core/lib/helpers/multi-lang";
import React from "react";
import { useTranslations } from "use-intl";

import type { CheckAction } from "./readiness-actions";

import { translateArticleContent, translateArticleText } from "./ai";
import { ArticleAiReview, useArticleReviewAvailable } from "./ai-review";
import {
  type ArticleCheck,
  articleChecks,
  articleContent,
  type ArticleTextField,
  type ArticleValues,
  type TranslatedField,
  translatedFieldStatus,
} from "./readiness";
import { SeoAudit } from "./seo-audit";
import { useArticleAi } from "./use-article-ai";

const AI_TRANSLATED_FIELDS = [
  "title",
  "content",
  "coverImageAlt",
] as const satisfies readonly TranslatedField[];

export interface ArticleEditorProps {
  contentTypeId: string;
  itemId: ContentId | undefined;
}

/**
 * Everything the article editor's parts share: values, the language being
 * edited (`target`, `null` for the source language), translation status and
 * AI actions, readiness checks, and the SEO / AI review sheets.
 */
export const useArticleEditor = ({
  contentTypeId,
  itemId,
}: ArticleEditorProps) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor");
  const { defaultLocale, files, header } = useContentForm();
  const languages = useLanguages();
  const source = defaultLocale ?? languages[0]?.code ?? "en";
  const locales = languages.map(language => language.code);
  const values = useContentFormValues() as ArticleValues;
  const valuesRef = React.useRef(values);
  React.useEffect(() => {
    valuesRef.current = values;
  });
  const setFormValue = useSetContentFormValue();
  const live = useContentLive();
  const replaceRichText = useContentRichTextReplace();
  const { emojis } = useEditorConfig();
  const ai = useArticleAi();
  const [target, setTarget] = React.useState<null | string>(null);
  const [contentRevision, setContentRevision] = React.useState(0);
  const [sheet, setSheet] = React.useState<"review" | "seo" | null>(null);
  const reviewAvailable = useArticleReviewAvailable();

  const languageName = (code: string) =>
    languages.find(language => language.code === code)?.name ?? code;
  const sourceName = languageName(source);
  const freshness = useTranslationFreshness({
    contentTypeId,
    fields: AI_TRANSLATED_FIELDS,
    itemId,
    source,
    values,
  });
  const outdated = locales.filter(
    code => code !== source && freshness.outdatedFields(code).length > 0,
  );
  const checks = articleChecks({ locales, outdated, source, values });
  const fieldLocale = target ?? source;
  const slugOk = getLangValue(values.friendlyUrl, fieldLocale).trim() !== "";
  const unready =
    checks.length - checks.filter(check => check.ok).length + (slugOk ? 0 : 1);

  const setLangValue = (
    field: ArticleTextField,
    locale: string,
    text: string,
  ) => {
    setFormValue(
      field,
      upsertLangValue(valuesRef.current[field], locale, text),
    );
  };

  const setContent = (locale: string, document: RichTextDocument) => {
    setFormValue(
      "content",
      upsertLangValue<null | RichTextDocument>(
        valuesRef.current.content,
        locale,
        document,
      ),
    );
    if (replaceRichText) {
      replaceRichText("content", locale, document);

      return;
    }
    setContentRevision(revision => revision + 1);
  };

  const statusOf = (field: TranslatedField, locale: string) =>
    translatedFieldStatus(values, field, { source, target: locale });

  const translateField = async (field: TranslatedField, to: string) => {
    if (field === "friendlyUrl") {
      const title =
        getLangValue(valuesRef.current.title, to) ||
        getLangValue(valuesRef.current.title, source);
      setLangValue("friendlyUrl", to, slugify(title));

      return;
    }

    await ai.run(
      `${field}:${to}`,
      async () => {
        if (field === "content") {
          const document = articleContent(valuesRef.current, source);
          if (!document) return;

          setContent(
            to,
            await translateArticleContent({
              customEmojis: emojis,
              document,
              from: source,
              to,
            }),
          );
          freshness.rememberAiTranslation(to, field);

          return;
        }

        setLangValue(
          field,
          to,
          await translateArticleText({
            from: source,
            text: getLangValue(valuesRef.current[field], source),
            to,
          }),
        );
        freshness.rememberAiTranslation(to, field);
      },
      t("translate.active", { language: languageName(to) }),
    );
  };

  const translateFields = async (to: string, fields: TranslatedField[]) => {
    await Promise.all(
      fields
        .filter(field => field !== "friendlyUrl")
        .map(async field => {
          await translateField(field, to);
        }),
    );
    if (fields.includes("friendlyUrl")) await translateField("friendlyUrl", to);
  };

  const aiUpdatableFields = (to: string) =>
    freshness
      .outdatedFields(to)
      .filter(field => !freshness.editedByPerson(to, field));

  const missingFields = (to: string) =>
    [...AI_TRANSLATED_FIELDS, "friendlyUrl" as const].filter(
      field => statusOf(field, to) === "missing",
    );

  const openLanguage = (code: null | string) => {
    setSheet(null);
    setTarget(code === source ? null : code);
  };

  const actionsFor = (check: ArticleCheck): CheckAction[] => {
    switch (check.id) {
      case "alt":
        return ai.available
          ? check.missing
              .filter(code => code !== source)
              .map(code => ({
                ai: true,
                label: t("translate.field_into", {
                  language: languageName(code),
                }),
                run: () => {
                  void translateField("coverImageAlt", code);
                },
              }))
          : [];
      case "outdated":
      case "translations":
        return (
          check.id === "outdated" ? check.outdated : Object.keys(check.missing)
        ).map(code => ({
          label: t("publish.checks.open", { language: languageName(code) }),
          run: () => {
            openLanguage(code);
          },
        }));
      default:
        return [];
    }
  };

  const editAlt = () => {
    setSheet(null);
    window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(
        'input[name="coverImageAlt"]',
      );
      const reduce = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      input?.scrollIntoView({
        behavior: reduce ? "auto" : "smooth",
        block: "center",
      });
      input?.focus({ preventScroll: true });
    }, 350);
  };

  const focusLanguage = live?.session.focus;
  React.useEffect(() => {
    focusLanguage?.(null, fieldLocale);
  }, [fieldLocale, focusLanguage]);

  const missing = checks.find(check => check.id === "translations")?.missing;
  const translationLanguages = languages
    .filter(language => language.code !== source)
    .map(language => ({
      code: language.code,
      missing: missing?.[language.code] ?? 0,
      name: language.name,
      outdated: outdated.includes(language.code),
    }));

  const contentField = (
    <React.Fragment key={`${fieldLocale}-${contentRevision}`}>
      <ContentFormField name="content" />
    </React.Fragment>
  );

  const reviewButton = reviewAvailable ? (
    <Button
      onClick={() => {
        setSheet("review");
      }}
      size="sm"
      type="button"
      variant="ghost"
    >
      <SparkleIcon aria-hidden weight="duotone" />
      <span className="max-sm:sr-only">{t("review.open")}</span>
    </Button>
  ) : null;

  const sheets = (
    <>
      <Sheet
        onOpenChange={open => {
          if (!open) setSheet(null);
        }}
        open={sheet === "seo"}
      >
        <SheetContent
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          keepMounted
        >
          <SheetHeader>
            <SheetTitle>{t("seo.title")}</SheetTitle>
            <SheetDescription>{t("seo.desc")}</SheetDescription>
          </SheetHeader>
          <div className="overflow-y-auto px-4 pb-6">
            <SeoAudit
              actionsFor={actionsFor}
              checks={checks}
              cover={files?.coverImage}
              languageName={languageName}
              locale={fieldLocale}
              onEditAlt={editAlt}
              sourceName={sourceName}
              values={values}
            />
          </div>
        </SheetContent>
      </Sheet>

      {reviewAvailable ? (
        <Sheet
          onOpenChange={open => {
            if (!open) setSheet(null);
          }}
          open={sheet === "review"}
        >
          <SheetContent
            className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
            keepMounted
          >
            <SheetHeader>
              <SheetTitle>{t("review.title")}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-6">
              <ArticleAiReview
                content={articleContent(values, fieldLocale)}
                locale={fieldLocale}
                onContentChange={next => {
                  setContent(fieldLocale, next);
                }}
                title={getLangValue(values.title, fieldLocale)}
              />
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );

  return {
    ai,
    aiUpdatableFields,
    checks,
    contentField,
    contentTypeId,
    fieldLocale,
    itemId,
    freshness,
    header,
    languageName,
    missingFields,
    openLanguage,
    reviewButton,
    setSheet,
    sheets,
    slugOk,
    source,
    sourceName,
    statusOf,
    t,
    target,
    translateField,
    translateFields,
    translationLanguages,
    unready,
    values,
  };
};

export type ArticleEditorState = ReturnType<typeof useArticleEditor>;
