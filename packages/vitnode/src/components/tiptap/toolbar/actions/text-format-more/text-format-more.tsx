import { useEditorState } from "@tiptap/react";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { CodeIcon } from "@/icons/code";
import { DotsThreeIcon } from "@/icons/dots-three";
import { EraserIcon } from "@/icons/eraser";
import { TextAlignCenterIcon } from "@/icons/text-align-center";
import { TextAlignJustifyIcon } from "@/icons/text-align-justify";
import { TextAlignLeftIcon } from "@/icons/text-align-left";
import { TextAlignRightIcon } from "@/icons/text-align-right";
import { TextStrikethroughIcon } from "@/icons/text-strikethrough";
import { TextUnderlineIcon } from "@/icons/text-underline";
import { CtrlOrCommandCharacter } from "@/lib/ctrl-or-command-character";

import { useToolbarEditor } from "../../use-toolbar-editor";

const ALIGNMENTS = [
  { value: "left", icon: <TextAlignLeftIcon />, shortcut: "L" },
  { value: "center", icon: <TextAlignCenterIcon />, shortcut: "E" },
  { value: "right", icon: <TextAlignRightIcon />, shortcut: "R" },
  { value: "justify", icon: <TextAlignJustifyIcon />, shortcut: "J" },
] as const;

export const TextFormatMore = () => {
  const t = useTranslations("core.global.editor");
  const { editor } = useToolbarEditor();
  const { isCode, isStrike, isUnderline, alignment } = useEditorState({
    editor,
    selector: ctx => ({
      isCode: ctx.editor.isActive("code"),
      isStrike: ctx.editor.isActive("strike"),
      isUnderline: ctx.editor.isActive("underline"),
      alignment:
        ALIGNMENTS.find(item => ctx.editor.isActive({ textAlign: item.value }))
          ?.value ?? "left",
    }),
  });
  const marks = [
    {
      id: "underline",
      label: t("underline"),
      icon: <TextUnderlineIcon />,
      shortcut: "+U",
      isActive: isUnderline,
      toggle: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      id: "strike",
      label: t("text_format_more.strike"),
      icon: <TextStrikethroughIcon />,
      shortcut: "+Shift+S",
      isActive: isStrike,
      toggle: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      id: "code",
      label: t("text_format_more.code"),
      icon: <CodeIcon />,
      shortcut: "+E",
      isActive: isCode,
      toggle: () => editor.chain().focus().toggleCode().run(),
    },
  ];

  return (
    <DropdownMenu>
      <TooltipWithContent text={t("text_format_more.label")}>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("text_format_more.label")}
              className={cn({
                "bg-accent": isCode || isStrike || isUnderline,
              })}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>
      </TooltipWithContent>

      <DropdownMenuContent className="min-w-60">
        {marks.map(mark => (
          <DropdownMenuItem
            className={cn({ "bg-accent": mark.isActive })}
            key={mark.id}
            onClick={mark.toggle}
          >
            {mark.icon}
            {mark.label}
            <DropdownMenuShortcut>
              <CtrlOrCommandCharacter />
              {mark.shortcut}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />

        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("alignments.label")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={alignment}>
            {ALIGNMENTS.map(item => (
              <DropdownMenuRadioItem
                key={item.value}
                onClick={() =>
                  editor.chain().focus().setTextAlign(item.value).run()
                }
                value={item.value}
              >
                {item.icon}
                {t(`alignments.${item.value}`)}
                <DropdownMenuShortcut>
                  <CtrlOrCommandCharacter />
                  +Shift+{item.shortcut}
                </DropdownMenuShortcut>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={() =>
            editor.chain().focus().unsetAllMarks().clearNodes().run()
          }
        >
          <EraserIcon />
          {t("text_format_more.clear")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
