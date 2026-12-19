import { TextItalicIcon } from "@phosphor-icons/react/ssr";
import { useEditorState } from "@tiptap/react";
import { useTranslations } from "use-intl";

import { Toggle } from "@/components/ui/toggle";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { useToolbarEditor } from "../use-toolbar-editor";
import { TooltipShortcut } from "./utils/tooltip-shortcut";

export const ItalicAction = () => {
  const t = useTranslations("core.global.editor");
  const { editor } = useToolbarEditor();
  const { isItalic } = useEditorState({
    editor,
    selector: ctx => {
      return {
        isItalic: ctx.editor.isActive("italic"),
      };
    },
  });

  return (
    <TooltipWithContent
      text={
        <>
          {t("italic")}
          <TooltipShortcut>+I</TooltipShortcut>
        </>
      }
    >
      <div>
        <Toggle
          aria-label={t("italic")}
          className="size-8"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          pressed={isItalic}
          size="sm"
        >
          <TextItalicIcon aria-hidden weight="duotone" />
        </Toggle>
      </div>
    </TooltipWithContent>
  );
};
