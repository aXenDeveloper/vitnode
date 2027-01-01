import type { Editor } from "@tiptap/react";

import { use, useMemo } from "react";
import { useTranslations } from "use-intl";

import {
  EditorProfilesContext,
  type EditorScope,
  toolsForEditor,
} from "@/components/editor-profiles";
import { Separator } from "@/components/ui/separator";
import { TooltipGroup } from "@/components/ui/tooltip";

import { useCachedSessionUser } from "../use-cached-session-user";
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

const ACTIONS = {
  headings: HeadingsAction,
  bold: BoldAction,
  italic: ItalicAction,
  more: TextFormatMore,
  color: ColorAction,
  lists: ListAction,
  link: LinkAction,
  emoji: EmojiAction,
  gif: GiphyAction,
  table: TableAction,
  code: CodeBlockAction,
  insert: InsertAction,
};

export const TipTapToolbar = ({
  editor,
  scope = "default",
}: {
  editor: Editor;
  scope?: EditorScope;
}) => {
  const role = useCachedSessionUser(user => (user ? String(user.roleId) : ""));
  const tools = toolsForEditor(
    use(EditorProfilesContext),
    scope,
    role ? Number(role) : null,
  );
  const t = useTranslations("core.global.editor");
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
          {tools?.map(tool => {
            const Action = ACTIONS[tool];

            return <Action key={tool} />;
          })}
          {!tools && <DefaultTools />}
        </div>
      </TooltipGroup>
    </ToolbarEditorContext>
  );
};

const DefaultTools = () => (
  <>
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
  </>
);
