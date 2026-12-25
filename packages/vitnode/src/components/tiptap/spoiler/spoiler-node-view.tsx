import { XIcon } from "@phosphor-icons/react/ssr";
import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
} from "@tiptap/react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { unwrapSpoiler } from "./commands";

/** Always open while writing, so nothing in it is edited out of sight. */
export const SpoilerNodeView = ({ editor, getPos }: ReactNodeViewProps) => {
  const t = useTranslations("core.global.editor");

  return (
    <NodeViewWrapper className="tiptap-spoiler">
      <div className="tiptap-spoiler-label" contentEditable={false}>
        <span className="shrink-0">{t("spoiler.label")}</span>
        <span className="text-muted-foreground min-w-0 flex-1 truncate font-normal">
          {t("blocks.spoiler.hint")}
        </span>
        <TooltipWithContent text={t("spoiler.remove")}>
          <Button
            aria-label={t("spoiler.remove")}
            className="-me-2"
            onClick={() => {
              const pos = getPos();
              if (pos !== undefined) unwrapSpoiler(editor, pos);
            }}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
        </TooltipWithContent>
      </div>
      <NodeViewContent className="tiptap-spoiler-content" />
    </NodeViewWrapper>
  );
};
