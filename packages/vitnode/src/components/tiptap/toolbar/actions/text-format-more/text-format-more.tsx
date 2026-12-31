import {
  CodeIcon,
  DotsThreeOutlineIcon,
  EraserIcon,
  TextAlignCenterIcon,
  TextAlignJustifyIcon,
  TextAlignLeftIcon,
  TextAlignRightIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react/ssr";
import { useEditorState } from "@tiptap/react";
import { cn } from "cn";
import { useState } from "react";
import { useLocale, useTranslations } from "use-intl";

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
import { CtrlOrCommandCharacter } from "@/lib/ctrl-or-command-character";

import { useToolbarEditor } from "../../use-toolbar-editor";

const ALIGNMENTS = [
  {
    value: "left",
    icon: <TextAlignLeftIcon aria-hidden />,
    shortcut: "L",
  },
  {
    value: "center",
    icon: <TextAlignCenterIcon aria-hidden />,
    shortcut: "E",
  },
  {
    value: "right",
    icon: <TextAlignRightIcon aria-hidden />,
    shortcut: "R",
  },
  {
    value: "justify",
    icon: <TextAlignJustifyIcon aria-hidden />,
    shortcut: "J",
  },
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
  const pl = useLocale().startsWith("pl");
  const [brush, setBrush] = useState<
    { type: string; attrs?: Record<string, string> }[]
  >([]);
  const block = editor.isActive("heading") ? "heading" : "paragraph";
  const indent = Number(editor.getAttributes(block).indent) || 0;
  const styles = [
    "bold",
    "italic",
    "underline",
    "strike",
    "subscript",
    "superscript",
  ];
  const marks = [
    {
      id: "underline",
      label: t("underline"),
      icon: <TextUnderlineIcon aria-hidden />,
      shortcut: "+U",
      isActive: isUnderline,
      toggle: () => editor.chain().focus().toggleUnderline().run(),
    },
    {
      id: "strike",
      label: t("text_format_more.strike"),
      icon: <TextStrikethroughIcon aria-hidden />,
      shortcut: "+Shift+S",
      isActive: isStrike,
      toggle: () => editor.chain().focus().toggleStrike().run(),
    },
    {
      id: "code",
      label: t("text_format_more.code"),
      icon: <CodeIcon aria-hidden />,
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
          <DotsThreeOutlineIcon aria-hidden weight="duotone" />
        </DropdownMenuTrigger>
      </TooltipWithContent>

      <DropdownMenuContent className="min-w-60">
        {marks.map(mark => (
          <DropdownMenuItem
            aria-checked={mark.isActive}
            className={cn({ "bg-accent": mark.isActive })}
            key={mark.id}
            onClick={mark.toggle}
            role="menuitemcheckbox"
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
          <DropdownMenuItem
            onClick={() => editor.chain().focus().toggleMark("subscript").run()}
          >
            {pl ? "Indeks dolny" : "Subscript"} · H₂O
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              editor.chain().focus().toggleMark("superscript").run()
            }
          >
            {pl ? "Indeks górny" : "Superscript"} · m²
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              const previous = editor.getAttributes("abbreviation").title;
              const title = window.prompt(
                pl ? "Rozwinięcie skrótu" : "Abbreviation meaning",
                typeof previous === "string" ? previous : "",
              );
              if (title === null) return;
              const chain = editor
                .chain()
                .focus()
                .extendMarkRange("abbreviation");
              if (title.trim())
                chain
                  .setMark("abbreviation", {
                    title: title.trim().slice(0, 240),
                  })
                  .run();
              else chain.unsetMark("abbreviation").run();
            }}
          >
            {pl ? "Objaśnij skrót" : "Explain abbreviation"}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              const color = editor.getAttributes("textStyle").color;
              const picked = styles
                .filter(name => editor.isActive(name))
                .map(type => ({ type }));
              setBrush(
                typeof color === "string"
                  ? [...picked, { type: "textStyle", attrs: { color } }]
                  : picked,
              );
            }}
          >
            {pl ? "Kopiuj formatowanie" : "Copy formatting"}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!brush.length}
            onClick={() => {
              const chain = editor.chain().focus();
              for (const style of styles) chain.unsetMark(style);
              chain.unsetColor();
              for (const style of brush) chain.setMark(style.type, style.attrs);
              chain.run();
            }}
          >
            {pl ? "Zastosuj formatowanie" : "Apply formatting"}
          </DropdownMenuItem>
          {[-1, 1].map(delta => (
            <DropdownMenuItem
              key={delta}
              disabled={indent + delta < 0 || indent + delta > 4}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes(block, { indent: indent + delta || null })
                  .run()
              }
            >
              {delta < 0
                ? pl
                  ? "Zmniejsz wcięcie"
                  : "Outdent"
                : pl
                  ? "Zwiększ wcięcie"
                  : "Indent"}
            </DropdownMenuItem>
          ))}
          <DropdownMenuLabel>
            {pl ? "Interlinia" : "Line spacing"}
          </DropdownMenuLabel>
          {["1.25", "1.5", "2", ""].map(value => (
            <DropdownMenuItem
              key={value}
              onClick={() =>
                editor
                  .chain()
                  .focus()
                  .updateAttributes(block, { lineHeight: value || null })
                  .run()
              }
            >
              {value || (pl ? "Domyślna" : "Default")}
            </DropdownMenuItem>
          ))}
          <DropdownMenuLabel>{t("alignments.label")} </DropdownMenuLabel>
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
          <EraserIcon aria-hidden weight="duotone" />
          {t("text_format_more.clear")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
