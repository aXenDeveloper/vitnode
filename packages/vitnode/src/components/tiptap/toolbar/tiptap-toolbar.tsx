import type { Editor } from "@tiptap/react";

import { useMemo } from "react";
import { useTranslations } from "use-intl";

import { useEditorConfig } from "@/components/editor-provider";
import { Separator } from "@/components/ui/separator";
import { TooltipGroup } from "@/components/ui/tooltip";

import { BoldAction } from "./actions/bold-action";
import { CodeBlockAction } from "./actions/code-block-action";
import { ColorAction } from "./actions/color-action";
import { EmojiAction } from "./actions/emoji-action";
import { GiphyAction } from "./actions/giphy-action";
import { HeadingsAction } from "./actions/headings-action";
import { InsertAction } from "./actions/insert-action";
import { ItalicAction } from "./actions/italic-action";
import { LinkAction } from "./actions/link-action";
import { ListAction } from "./actions/list-action";
import { TableAction } from "./actions/table-action";
import { TextFormatMore } from "./actions/text-format-more/text-format-more";
import { useRovingToolbar } from "./use-roving-toolbar";
import { ToolbarEditorContext } from "./use-toolbar-editor";

export const TipTapToolbar = ({ editor }: { editor: Editor }) => {
  const t = useTranslations("core.global.editor");
  const { contributions } = useEditorConfig();
  const contextValue = useMemo(() => ({ editor }), [editor]);
  const { onFocus, onKeyDown, ref: toolbarRef } = useRovingToolbar();

  return (
    <ToolbarEditorContext value={contextValue}>
      <TooltipGroup>
        <div
          aria-label={t("toolbar")}
          className="bg-muted text-muted-foreground [&_button[aria-pressed=true]]:bg-card [&_button[aria-pressed=true]]:text-card-foreground no-scrollbar supports-[animation-timeline:scroll()]:scroll-fade-x sticky top-0 z-10 flex h-10 items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-t-lg py-1 *:shrink-0 *:data-[slot=separator]:mx-1 [&_button:focus-visible]:outline-offset-[-2px] [&_button[aria-pressed=true]]:shadow-xs"
          onFocus={onFocus}
          onKeyDown={onKeyDown}
          ref={toolbarRef}
          role="toolbar"
        >
          <HeadingsAction />
          <Separator orientation="vertical" />
          <BoldAction />
          <ItalicAction />
          <TextFormatMore />
          <ColorAction />
          <Separator orientation="vertical" />
          <ListAction />
          <Separator orientation="vertical" />
          <LinkAction />
          <EmojiAction />
          <GiphyAction />
          <TableAction />
          <CodeBlockAction />
          <Separator orientation="vertical" />
          <InsertAction />
          {contributions?.map(({ action: Action, id }) =>
            Action ? <Action editor={editor} key={id} /> : null,
          )}
        </div>
      </TooltipGroup>
    </ToolbarEditorContext>
  );
};
