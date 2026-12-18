import { useEditorState } from "@tiptap/react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CaretDownIcon } from "@/icons/caret-down";
import { ParagraphIcon } from "@/icons/paragraph";
import { TextHFourIcon } from "@/icons/text-h-four";
import { TextHOneIcon } from "@/icons/text-h-one";
import { TextHThreeIcon } from "@/icons/text-h-three";
import { TextHTwoIcon } from "@/icons/text-h-two";
import { CtrlOrCommandCharacter } from "@/lib/ctrl-or-command-character";

import { SUPPORTED_HEADINGS_LEVELS } from "../../extension";
import { useToolbarEditor } from "../use-toolbar-editor";

const ICONS = {
  paragraph: <ParagraphIcon />,
  heading_1: <TextHOneIcon />,
  heading_2: <TextHTwoIcon />,
  heading_3: <TextHThreeIcon />,
  heading_4: <TextHFourIcon />,
};

export const HeadingsAction = () => {
  const t = useTranslations("core.global.editor");
  const { editor } = useToolbarEditor();
  const activeValue = useEditorState({
    editor,
    selector: ctx => {
      if (!ctx.editor.isActive("heading")) return "paragraph";
      const level = ctx.editor.getAttributes("heading").level;

      return `heading-${level}`;
    },
  });

  const options = [
    {
      value: "paragraph",
      label: t("paragraph"),
      icon: ICONS.paragraph,
      shortcut: "0",
    },
    ...SUPPORTED_HEADINGS_LEVELS.map(level => ({
      value: `heading-${level}`,
      label: t("heading", { level }),
      icon: ICONS[`heading_${level}`],
      shortcut: level.toString(),
    })),
  ];
  const activeOption = options.find(o => o.value === activeValue) ?? options[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button className="w-32 justify-between" size="sm" variant="ghost" />
        }
      >
        {activeOption.icon}
        {activeOption.label}

        <CaretDownIcon className="ml-auto" />
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-56">
        <DropdownMenuRadioGroup value={activeValue}>
          {options.map(item => (
            <DropdownMenuRadioItem
              key={item.value}
              onClick={() => {
                if (item.value === "paragraph") {
                  editor.chain().focus().setParagraph().run();
                } else {
                  const level = parseInt(item.value.split("-")[1]) as
                    | 1
                    | 2
                    | 3
                    | 4;
                  editor.chain().focus().toggleHeading({ level }).run();
                }
              }}
              value={item.value}
            >
              {item.icon}
              {item.label}
              <DropdownMenuShortcut>
                <CtrlOrCommandCharacter />
                +Alt+{item.shortcut}
              </DropdownMenuShortcut>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
