import { RichTextContent } from "@vitnode/core/components/rich-text";
import { ActionSwapText } from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@vitnode/core/components/ui/tabs";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { ContentLiveLanguagePresence } from "@vitnode/core/content/admin-form";
import { cn } from "cn";
import {
  CheckCheckIcon,
  ChevronDownIcon,
  LanguagesIcon,
  LoaderCircleIcon,
  SparklesIcon,
} from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { ArticleEditorState } from "./use-article-editor";

import { EditorFrame } from "./frame";
import {
  CheckMark,
  LanguageDot,
  ProgressMeter,
  type TranslationState,
} from "./progress";
import { articleContent, fieldText, type TranslatedField } from "./readiness";

/** The fields a translation covers, in the order the editor shows them. */
const TRANSLATION_FIELDS = [
  "title",
  "friendlyUrl",
  "content",
  "coverImageAlt",
] as const satisfies readonly TranslatedField[];

type FieldState = "unavailable" | TranslationState;

const fieldState = (
  editor: ArticleEditorState,
  field: TranslatedField,
  to: string,
): FieldState => {
  const status = editor.statusOf(field, to);
  if (status !== "done") return status;

  return (editor.freshness.outdatedFields(to) as string[]).includes(field)
    ? "outdated"
    : "done";
};

/** Fields with something to translate into `to`, and how many are done. */
export const translationProgress = (editor: ArticleEditorState, to: string) => {
  const states = TRANSLATION_FIELDS.map(field =>
    fieldState(editor, field, to),
  ).filter(state => state !== "unavailable");

  return {
    done: states.filter(state => state === "done").length,
    outdated: states.filter(state => state === "outdated").length,
    total: states.length,
  };
};

const languageState = (
  editor: ArticleEditorState,
  code: string,
): TranslationState => {
  const language = editor.translationLanguages.find(item => item.code === code);
  if (!language) return "done";
  if (language.missing > 0) return "missing";

  return language.outdated ? "outdated" : "done";
};

const isPending = (
  editor: ArticleEditorState,
  field: TranslatedField,
  to: string,
) => editor.ai.isPending(`${field}:${to}`);

/**
 * Which language the article's fields show: the source language, then every
 * translation with its status. Renders nothing for a single-language site.
 */
export const LanguageTabs = ({
  className,
  compact = false,
  editor,
}: {
  className?: string;
  /** Below `sm`, drops the "source" note from the source tab. */
  compact?: boolean;
  editor: ArticleEditorState;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.translate");
  if (editor.translationLanguages.length === 0) return null;

  return (
    <Tabs
      className={className}
      onValueChange={value => {
        editor.openLanguage(value as string);
      }}
      value={editor.fieldLocale}
    >
      <TabsList
        aria-label={t("languages")}
        className="max-w-full overflow-x-auto"
      >
        <TabsTrigger value={editor.source}>
          {editor.sourceName}
          <span
            className={cn(
              "text-muted-foreground text-xs font-normal",
              compact && "max-sm:sr-only",
            )}
          >
            {t("tab_source")}
          </span>
        </TabsTrigger>
        {editor.translationLanguages.map(language => {
          const state = languageState(editor, language.code);

          return (
            <TabsTrigger key={language.code} value={language.code}>
              <LanguageDot status={state} />
              {language.name}
              {language.missing > 0 ? (
                <span className="text-muted-foreground text-xs font-normal tabular-nums">
                  {language.missing}
                </span>
              ) : null}
              <span className="sr-only">
                {state === "missing"
                  ? t("missing", { count: language.missing })
                  : state === "outdated"
                    ? t("outdated")
                    : t("complete")}
              </span>
              <ContentLiveLanguagePresence locale={language.code} />
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
};

/** "Translate N missing" or "Update changed" for one language, as one button. */
export const TranslateMissingButton = ({
  className,
  editor,
  size = "sm",
  to,
  variant = "outline",
}: {
  className?: string;
  editor: ArticleEditorState;
  size?: "sm" | "xs";
  to: string;
  variant?: "ghost" | "outline";
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor");
  if (!editor.ai.available) return null;
  const missing = editor.missingFields(to);
  const fields = missing.length > 0 ? missing : editor.aiUpdatableFields(to);
  if (fields.length === 0) return null;
  const pending = TRANSLATION_FIELDS.some(field =>
    isPending(editor, field, to),
  );

  return (
    <Button
      className={className}
      isLoading={pending}
      onClick={() => {
        void editor.translateFields(to, fields);
      }}
      size={size}
      type="button"
      variant={variant}
    >
      <SparklesIcon aria-hidden />
      <ActionSwapText
        value={
          pending ? "translating" : missing.length > 0 ? "missing" : "changed"
        }
      >
        {pending
          ? t("ai.translating")
          : missing.length > 0
            ? t("translate.missing_fields")
            : t("translate.update_changed")}
      </ActionSwapText>
    </Button>
  );
};

/** ✨ for one field: AI translation, or the slug built from the title. */
const FieldTranslateButton = ({
  editor,
  field,
  to,
}: {
  editor: ArticleEditorState;
  field: TranslatedField;
  to: string;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.translate");
  if (field !== "friendlyUrl" && !editor.ai.available) return null;
  const pending = isPending(editor, field, to);
  const label =
    field === "friendlyUrl"
      ? t("slug")
      : t("from", { language: editor.sourceName });

  return (
    <TooltipWithContent text={label}>
      <Button
        aria-label={label}
        className="text-primary size-8 px-0"
        disabled={pending}
        onClick={() => {
          void editor.translateField(field, to);
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        {pending ? (
          <LoaderCircleIcon
            aria-hidden
            className="animate-spin motion-reduce:animate-none"
          />
        ) : (
          <SparklesIcon aria-hidden />
        )}
      </Button>
    </TooltipWithContent>
  );
};

/** Scrolls to a field, focuses it and rings it for a moment. */
const focusField = (field: TranslatedField) => {
  const element = document.querySelector<HTMLElement>(
    field === "content" ? ".ProseMirror" : `[name="${field}"]`,
  );
  if (!element) return;
  const ringed =
    element.closest<HTMLElement>("[data-slot=input-group]") ?? element;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({
    behavior: reduce ? "auto" : "smooth",
    block: "center",
  });
  element.focus({ preventScroll: true });
  ringed.style.transition = "box-shadow 150ms ease-out";
  ringed.style.boxShadow =
    "0 0 0 4px color-mix(in oklab, var(--primary) 30%, transparent)";
  window.setTimeout(() => {
    ringed.style.transition = "box-shadow 700ms ease-out";
    ringed.style.boxShadow = "";
  }, 700);
};

/**
 * The sidebar card while translating: each field as a check, with its AI
 * action, a jump to the field, and the bulk actions for the language.
 */
export const TranslationChecklist = ({
  editor,
  to,
}: {
  editor: ArticleEditorState;
  to: string;
}) => {
  const t = useTranslations("@vitnode/blog");
  const rows = TRANSLATION_FIELDS.map(field => ({
    field,
    state: fieldState(editor, field, to),
  })).filter(
    (row): row is { field: (typeof row)["field"]; state: TranslationState } =>
      row.state !== "unavailable",
  );
  const done = rows.filter(row => row.state === "done").length;
  const outdated = editor.freshness.outdatedFields(to);

  return (
    <EditorFrame
      action={
        <span className="text-muted-foreground text-sm tabular-nums">
          {done}/{rows.length}
        </span>
      }
      icon={LanguagesIcon}
      panelClassName="gap-3"
      title={t("admin.article.editor.translate.checklist_title", {
        language: editor.languageName(to),
      })}
    >
      <ProgressMeter
        done={done}
        total={rows.length}
        warn={rows.some(row => row.state === "outdated")}
      />
      <ul className="flex flex-col gap-1">
        {rows.map(row => (
          <li className="flex min-h-8 items-center gap-2.5" key={row.field}>
            <CheckMark ok={row.state === "done"} />
            <button
              className="flex-1 text-start text-sm underline-offset-4 hover:underline"
              onClick={() => {
                focusField(row.field);
              }}
              type="button"
            >
              {t(`content.post.fields.${row.field}`)}
            </button>
            <span className="sr-only">
              {t(
                `admin.article.editor.translate.status.${row.state === "outdated" ? "done" : row.state}`,
              )}
            </span>
            {row.state === "outdated" ? (
              <Badge variant="warning">
                {t("admin.article.editor.translate.outdated")}
              </Badge>
            ) : null}
            {row.state === "done" ? null : (
              <FieldTranslateButton editor={editor} field={row.field} to={to} />
            )}
          </li>
        ))}
      </ul>
      <TranslateMissingButton className="w-full" editor={editor} to={to} />
      {outdated.length > 0 ? (
        <Button
          className="w-full"
          onClick={() => {
            editor.freshness.markReviewed(to, outdated);
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          <CheckCheckIcon aria-hidden />
          {t("admin.article.editor.translate.mark_reviewed")}
        </Button>
      ) : null}
    </EditorFrame>
  );
};

/** "2/4 translated" + the bulk action, for the compact header bar. */
export const TranslationProgress = ({
  editor,
}: {
  editor: ArticleEditorState;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.translate");
  if (!editor.target) return null;
  const { done, total } = translationProgress(editor, editor.target);

  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground text-xs tabular-nums max-sm:hidden">
        {t("progress", { done, total })}
      </span>
      <TranslateMissingButton
        editor={editor}
        size="xs"
        to={editor.target}
        variant="ghost"
      />
    </div>
  );
};

/** One line of the source content above the body while translating; expands. */
export const ContentSourceLine = ({
  editor,
}: {
  editor: ArticleEditorState;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor.translate");
  const [expanded, setExpanded] = React.useState(false);
  const text = fieldText(editor.values, "content", editor.source);
  if (!text) return null;

  return (
    <div className="flex flex-col gap-2">
      <button
        aria-expanded={expanded}
        className="text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1 text-start text-xs"
        onClick={() => {
          setExpanded(value => !value);
        }}
        type="button"
      >
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 transition-[rotate] duration-200 ease-out motion-reduce:transition-none",
            expanded && "rotate-180",
          )}
        />
        <span className="shrink-0 font-medium">
          {t("source_label", { language: editor.sourceName })}
        </span>
        <span className="truncate" lang={editor.source}>
          {text}
        </span>
        <span className="sr-only">
          {expanded
            ? t("hide_source")
            : t("show_source", { language: editor.sourceName })}
        </span>
      </button>
      {expanded ? (
        <div
          className="bg-muted/50 rounded-md px-3 py-2 text-sm transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0"
          lang={editor.source}
        >
          <RichTextContent
            content={articleContent(editor.values, editor.source)}
          />
        </div>
      ) : null}
    </div>
  );
};
