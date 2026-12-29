import { PencilLineIcon } from "@phosphor-icons/react/ssr";
import { AutoFormFileDisplayContext } from "@vitnode/core/components/form/fields/file-display";
import { MultiLangLanguageContext } from "@vitnode/core/components/form/fields/multi-lang-language";
import { Separator } from "@vitnode/core/components/ui/separator";
import {
  ContentFormField,
  ContentFormHeader,
  ContentFormHiddenNotice,
  ContentFormPublicationLabel,
  ContentFormSaveMenu,
} from "@vitnode/core/content/admin-form";
import { getLangValue } from "@vitnode/core/lib/helpers/multi-lang";
import { cn } from "cn";
import React from "react";

import type { TranslatedField } from "./readiness";
import type {
  ArticleEditorProps,
  ArticleEditorState,
} from "./use-article-editor";

import { ArticleFieldSourceContext } from "./fields";
import { EditorFrame } from "./frame";
import { ArticlePreview } from "./preview";
import { OrganisationFrame, StatusFrame } from "./sidebar";
import {
  ContentTranslation,
  LanguageTabs,
  TranslationProgress,
} from "./translate";
import { useArticleEditor } from "./use-article-editor";

/** Sets the preview apart from the save actions. */
const ActionDivider = () => (
  <Separator
    className="data-[orientation=vertical]:h-6 max-sm:hidden"
    orientation="vertical"
  />
);

/** True once `ref` (a zero-height marker) has scrolled above the viewport. */
const useScrolledPast = (ref: React.RefObject<HTMLElement | null>) => {
  const [past, setPast] = React.useState(false);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setPast(entry.boundingClientRect.top < 0);
      },
      { threshold: [0, 1] },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [ref]);

  return past;
};

/**
 * Slides in at the top once the page header has scrolled away, so the
 * language switcher and the save actions stay in reach.
 */
const StickyHeaderBar = ({ editor }: { editor: ArticleEditorState }) => {
  const marker = React.useRef<HTMLDivElement>(null);
  const past = useScrolledPast(marker);

  return (
    <>
      <div aria-hidden className="-mt-6 h-0" ref={marker} />
      <div className="sticky top-3 z-30 -mt-6 h-0">
        <div
          className={cn(
            "bg-background/90 supports-backdrop-filter:bg-background/75 ring-foreground/10 absolute inset-x-0 top-0 flex items-center gap-2 rounded-xl px-2 py-2 shadow-lg ring-1 backdrop-blur transition-[opacity,translate] ease-out motion-reduce:transition-opacity sm:px-3",
            past
              ? "translate-y-0 opacity-100 duration-200"
              : "pointer-events-none -translate-y-2 opacity-0 duration-150",
          )}
          inert={!past}
        >
          <LanguageTabs className="min-w-0" compact editor={editor} />
          <div className="ms-auto flex shrink-0 items-center gap-2">
            <div className="max-sm:hidden">
              <TranslationProgress editor={editor} />
            </div>
            <ArticlePreview compact editor={editor} />
            <ActionDivider />
            <ContentFormSaveMenu compact />
          </div>
        </div>
      </div>
    </>
  );
};

/** Feeds a field its source-language text while a translation is open. */
const FieldSource = ({
  children,
  editor,
  field,
}: {
  children: React.ReactNode;
  editor: ArticleEditorState;
  field: Exclude<TranslatedField, "content">;
}) =>
  editor.target ? (
    <ArticleFieldSourceContext
      value={{
        sourceName: editor.sourceName,
        text: getLangValue(editor.values[field], editor.source),
      }}
    >
      {children}
    </ArticleFieldSourceContext>
  ) : (
    <>{children}</>
  );

/**
 * The blog article editor: title, URL, cover and body in one card, with
 * organisation and publish (or translation) status in the side column. The
 * language tabs switch every translated field in place.
 */
export const ArticleEditor = (props: ArticleEditorProps) => {
  const editor = useArticleEditor(props);
  const { fieldLocale, t, target } = editor;

  return (
    <div className="@container/article-editor flex flex-col gap-6">
      <ContentFormHeader>
        <ContentFormPublicationLabel className="max-sm:hidden" />
        <LanguageTabs editor={editor} />
        <ArticlePreview editor={editor} />
        <ActionDivider />
        <ContentFormSaveMenu />
      </ContentFormHeader>
      <StickyHeaderBar editor={editor} />
      <ContentFormHiddenNotice />

      <div className="grid grid-cols-1 items-start gap-6 @4xl/article-editor:grid-cols-[minmax(0,1fr)_20rem]">
        <MultiLangLanguageContext value={fieldLocale}>
          <EditorFrame
            action={editor.reviewButton}
            description={
              target
                ? t("article.translating", {
                    language: editor.languageName(target),
                  })
                : t("article.desc", { language: editor.sourceName })
            }
            icon={PencilLineIcon}
            panelClassName="gap-6 p-4 sm:p-6"
            title={t("article.title")}
          >
            <div
              className="flex flex-col gap-4 transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0"
              key={`head-${fieldLocale}`}
            >
              <FieldSource editor={editor} field="title">
                <ContentFormField name="title" />
              </FieldSource>
              <FieldSource editor={editor} field="friendlyUrl">
                <ContentFormField name="friendlyUrl" />
              </FieldSource>
            </div>

            {/* The cover is shared by every language, so it never re-mounts. */}
            <section
              aria-label={t("cover")}
              className="flex flex-col gap-3 border-y py-6"
            >
              <AutoFormFileDisplayContext value="cover">
                <ContentFormField name="coverImage" />
              </AutoFormFileDisplayContext>
              <FieldSource editor={editor} field="coverImageAlt">
                <ContentFormField name="coverImageAlt" />
              </FieldSource>
            </section>

            <div
              className="flex flex-col gap-2 transition-opacity duration-150 ease-out motion-reduce:transition-none starting:opacity-0"
              key={`body-${fieldLocale}`}
            >
              {target ? (
                <ContentTranslation editor={editor} to={target} />
              ) : (
                editor.contentField
              )}
            </div>
          </EditorFrame>
        </MultiLangLanguageContext>

        <aside className="flex min-w-0 flex-col gap-4 @4xl/article-editor:sticky @4xl/article-editor:top-20">
          <OrganisationFrame editor={editor} />
          <StatusFrame editor={editor} />
        </aside>
      </div>
      {editor.sheets}
    </div>
  );
};
