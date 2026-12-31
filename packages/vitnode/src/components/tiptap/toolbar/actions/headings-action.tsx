import {
  CaretDownIcon,
  ParagraphIcon,
  TextHFourIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
} from "@phosphor-icons/react/ssr";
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
import { CtrlOrCommandCharacter } from "@/lib/ctrl-or-command-character";

import { SUPPORTED_HEADINGS_LEVELS } from "../../extension";
import { useToolbarEditor } from "../use-toolbar-editor";

const ICONS = {
  paragraph: <ParagraphIcon aria-hidden weight="duotone" />,
  heading_1: <TextHOneIcon aria-hidden />,
  heading_2: <TextHTwoIcon aria-hidden />,
  heading_3: <TextHThreeIcon aria-hidden />,
  heading_4: <TextHFourIcon aria-hidden />,
  heading_5: null,
  heading_6: null,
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
          <Button
            className="bg-card text-card-foreground ring-border ms-0.5 w-32 justify-between shadow-xs ring-1"
            size="sm"
            variant="ghost"
          />
        }
      >
        {activeOption.icon}
        {activeOption.label}

        <CaretDownIcon aria-hidden className="ml-auto" />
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
                    | 4
                    | 5
                    | 6;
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
