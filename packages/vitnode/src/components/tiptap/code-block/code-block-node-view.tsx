import { HashIcon } from "@phosphor-icons/react/ssr";
import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import {
  RICH_TEXT_CODE_FILENAME_MAX_LENGTH,
  sanitizeRichTextCodeFilename,
  sanitizeRichTextCodeLanguage,
} from "@vitnode/api/content/rich-text/elements";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Card, CardPanel } from "@/components/ui/card";
import { CodeBlockCopy, CodeBlockHeader } from "@/components/ui/code-block";
import {
  CODE_LANGUAGES,
  codeLanguageValue,
  PLAIN_TEXT_LANGUAGE,
} from "@/components/ui/code-block-utils";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Toggle } from "@/components/ui/toggle";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { languageOfFilename } from "./detect-language";

type CodeLanguageOption = (typeof CODE_LANGUAGES)[number];

export const EditorCodeBlockNodeView = ({
  editor,
  getPos,
  node,
  updateAttributes,
}: ReactNodeViewProps) => {
  const t = useTranslations("core.global.editor");
  const language =
    sanitizeRichTextCodeLanguage(node.attrs.language) ?? PLAIN_TEXT_LANGUAGE;
  const filename =
    typeof node.attrs.filename === "string" ? node.attrs.filename : "";
  // Tiptap renders a changed attribute a moment later, which would throw the
  // caret to the end of the field. While typing, the field shows its own text.
  const [draft, setDraft] = React.useState<null | string>(null);
  const lineNumbers = node.attrs.lineNumbers !== false;
  const plainText = { label: t("code_plain_text"), value: PLAIN_TEXT_LANGUAGE };
  // An alias such as `ts` selects its language. One without colors, from a
  // paste or an import, stays on the list so it isn't lost.
  const selected: CodeLanguageOption =
    language === PLAIN_TEXT_LANGUAGE
      ? plainText
      : (CODE_LANGUAGES.find(
          option => option.value === codeLanguageValue(language),
        ) ?? { label: language, value: language });
  const items = [
    plainText,
    ...CODE_LANGUAGES,
    ...(selected === plainText || CODE_LANGUAGES.includes(selected)
      ? []
      : [selected]),
  ];

  return (
    <Card
      className="w-full max-w-full"
      render={<NodeViewWrapper as="figure" data-slot="code-block" />}
      variant="secondary"
    >
      <CodeBlockHeader
        className={
          editor.isEditable ? "@container flex-wrap gap-1 ps-1" : undefined
        }
        contentEditable={false}
      >
        {editor.isEditable ? (
          <>
            <Combobox
              filter={(item, query) =>
                item.label.toLowerCase().includes(query.trim().toLowerCase()) ||
                item.value === codeLanguageValue(query.trim())
              }
              isItemEqualToValue={(item, value) => item.value === value.value}
              items={items}
              onValueChange={item => {
                if (item)
                  updateAttributes({
                    language: item.value,
                    languageDetected: false,
                  });
              }}
              value={selected}
            >
              <ComboboxTrigger
                aria-label={t("code_language")}
                render={
                  <Button
                    className="h-7 px-2 text-xs"
                    size="sm"
                    variant="ghost"
                  />
                }
              >
                <ComboboxValue />
              </ComboboxTrigger>
              <ComboboxContent className="w-56">
                <ComboboxInput
                  aria-label={t("code_language_search")}
                  placeholder={t("code_language_search")}
                  showTrigger={false}
                />
                <ComboboxEmpty>{t("code_language_empty")}</ComboboxEmpty>
                <ComboboxList>
                  {(item: CodeLanguageOption) => (
                    <ComboboxItem key={item.value} value={item}>
                      {item.label}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
            <input
              aria-label={t("code_filename")}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              className="text-foreground placeholder:text-muted-foreground hover:bg-foreground/5 focus-visible:outline-ring h-7 min-w-0 flex-1 rounded-md bg-transparent px-2 text-base focus-visible:outline-2 focus-visible:-outline-offset-2 @max-xs:order-last @max-xs:mb-1 @max-xs:basis-full pointer-fine:text-xs"
              maxLength={RICH_TEXT_CODE_FILENAME_MAX_LENGTH}
              onBlur={() => {
                setDraft(null);
              }}
              onChange={event => {
                setDraft(event.target.value);
                const named = languageOfFilename(event.target.value);
                updateAttributes({
                  filename: event.target.value || null,
                  // A new extension also replaces a language picked earlier.
                  ...(named !== null && named !== languageOfFilename(filename)
                    ? { language: named, languageDetected: true }
                    : {}),
                });
              }}
              onKeyDown={event => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                // Enter would submit the form around the editor. Go on to the
                // code instead.
                event.preventDefault();
                const pos = getPos();
                if (pos === undefined) return;
                // `commands.focus` waits a frame, so fast typing would still
                // land in this field.
                editor.commands.setTextSelection(pos + 1);
                editor.view.focus();
              }}
              placeholder={t("code_filename")}
              spellCheck={false}
              type="text"
              value={draft ?? filename}
            />
            <TooltipWithContent text={t("code_line_numbers")}>
              <Toggle
                aria-label={t("code_line_numbers")}
                className="ms-auto size-7 min-w-7 shrink-0 px-0"
                onPressedChange={pressed => {
                  updateAttributes({ lineNumbers: pressed });
                }}
                pressed={lineNumbers}
                size="sm"
              >
                <HashIcon aria-hidden />
              </Toggle>
            </TooltipWithContent>
          </>
        ) : (
          <bdi className="truncate">
            {sanitizeRichTextCodeFilename(filename) ??
              (language === PLAIN_TEXT_LANGUAGE ? null : selected.label)}
          </bdi>
        )}
        <CodeBlockCopy code={node.textContent} />
      </CodeBlockHeader>
      <CardPanel>
        <div className="flex min-w-0 font-mono text-sm leading-5" dir="ltr">
          {lineNumbers && (
            <span
              aria-hidden="true"
              className="text-muted-foreground shrink-0 px-3 py-3 text-right whitespace-pre! tabular-nums select-none"
              contentEditable={false}
            >
              {node.textContent
                .split("\n")
                .map((_, index) => index + 1)
                .join("\n")}
            </span>
          )}
          <NodeViewContent<"pre">
            as="pre"
            className={cn(
              "min-w-0 flex-1 overflow-x-auto rounded-[inherit] whitespace-pre! [&>code]:block [&>code]:w-max [&>code]:min-w-full [&>code]:py-3 [&>code]:pr-4",
              !lineNumbers && "[&>code]:pl-4",
            )}
            spellCheck={false}
          />
        </div>
      </CardPanel>
    </Card>
  );
};
