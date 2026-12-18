import { CodeBlockIcon } from "@phosphor-icons/react/ssr";
import { useEditorState } from "@tiptap/react";
import { useTranslations } from "use-intl";

import { Toggle } from "@/components/ui/toggle";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { useToolbarEditor } from "../use-toolbar-editor";
import { TooltipShortcut } from "./utils/tooltip-shortcut";

export const CodeBlockAction = () => {
  const t = useTranslations("core.global.editor");
  const { editor } = useToolbarEditor();
  const isCodeBlock = useEditorState({
    editor,
    selector: ctx => ctx.editor.isActive("codeBlock"),
  });

  return (
    <TooltipWithContent
      text={
        <>
          {t("code_block")}
          <TooltipShortcut>+Alt+C</TooltipShortcut>
        </>
      }
    >
      <div>
        <Toggle
          aria-label={t("code_block")}
          className="size-8"
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          pressed={isCodeBlock}
          size="sm"
        >
          <CodeBlockIcon aria-hidden weight="duotone" />
        </Toggle>
      </div>
    </TooltipWithContent>
  );
};
