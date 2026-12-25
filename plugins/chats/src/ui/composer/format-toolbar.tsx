import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  CheckIcon,
  CodeBlockIcon,
  CodeIcon,
  EyeSlashIcon,
  LinkBreakIcon,
  LinkIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  QuotesIcon,
  TextBolderIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react/ssr";
import { type Editor, useEditorState } from "@tiptap/react";
import { Button } from "@vitnode/core/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@vitnode/core/components/ui/popover";
import {
  TooltipGroup,
  TooltipWithContent,
} from "@vitnode/core/components/ui/tooltip";
import React from "react";
import { useTranslations } from "use-intl";

type Format =
  | "blockquote"
  | "bold"
  | "bulletList"
  | "code"
  | "codeBlock"
  | "italic"
  | "orderedList"
  | "spoiler"
  | "strike"
  | "underline";

const FORMATS: readonly {
  icon: PhosphorIcon;
  id: Format;
  isDuotone?: boolean;
  toggle: (editor: Editor) => boolean;
}[] = [
  {
    icon: TextBolderIcon,
    id: "bold",
    toggle: editor => editor.chain().focus().toggleBold().run(),
  },
  {
    icon: TextItalicIcon,
    id: "italic",
    toggle: editor => editor.chain().focus().toggleItalic().run(),
  },
  {
    icon: TextUnderlineIcon,
    id: "underline",
    toggle: editor => editor.chain().focus().toggleUnderline().run(),
  },
  {
    icon: TextStrikethroughIcon,
    id: "strike",
    toggle: editor => editor.chain().focus().toggleStrike().run(),
  },
  {
    icon: EyeSlashIcon,
    id: "spoiler",
    isDuotone: true,
    toggle: editor => editor.chain().focus().toggleSpoiler().run(),
  },
  {
    icon: CodeIcon,
    id: "code",
    toggle: editor => editor.chain().focus().toggleCode().run(),
  },
  {
    icon: CodeBlockIcon,
    id: "codeBlock",
    isDuotone: true,
    toggle: editor => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    icon: QuotesIcon,
    id: "blockquote",
    isDuotone: true,
    toggle: editor => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    icon: ListBulletsIcon,
    id: "bulletList",
    toggle: editor => editor.chain().focus().toggleBulletList().run(),
  },
  {
    icon: ListNumbersIcon,
    id: "orderedList",
    toggle: editor => editor.chain().focus().toggleOrderedList().run(),
  },
];

const keepSelection = (event: React.MouseEvent) => {
  event.preventDefault();
};

const toHref = (text: string): null | string => {
  const value = text.trim();
  if (value === "") return null;
  const href = /^(?:https?:|mailto:|\/(?!\/))/i.test(value)
    ? value
    : `https://${value}`;

  return href.startsWith("/") || URL.canParse(href) ? href : null;
};

const LinkControl = ({
  editor,
  isActive,
}: {
  editor: Editor;
  isActive: boolean;
}) => {
  const t = useTranslations("@vitnode/chats.composer.format");
  const [isOpen, setIsOpen] = React.useState(false);
  const [value, setValue] = React.useState("");
  const [hasError, setHasError] = React.useState(false);
  const errorId = React.useId();

  const save = () => {
    const href = toHref(value);
    if (!href) {
      setHasError(true);

      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !isActive) {
      chain
        .insertContent({
          marks: [{ attrs: { href }, type: "link" }],
          text: value.trim(),
          type: "text",
        })
        .run();
    } else {
      chain.setLink({ href }).run();
    }
    setIsOpen(false);
  };

  return (
    <Popover
      onOpenChange={open => {
        if (open) {
          const { href } = editor.getAttributes("link");
          setValue(typeof href === "string" ? href : "");
          setHasError(false);
        }
        setIsOpen(open);
      }}
      open={isOpen}
    >
      <TooltipWithContent text={t("link")}>
        <PopoverTrigger
          render={
            <Button
              aria-label={t("link")}
              aria-pressed={isActive}
              className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onMouseDown={keepSelection}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <LinkIcon aria-hidden />
        </PopoverTrigger>
      </TooltipWithContent>
      <PopoverContent className="w-72 max-w-[calc(100vw-1rem)]" side="top">
        <InputGroup>
          <InputGroupInput
            aria-describedby={hasError ? errorId : undefined}
            aria-invalid={hasError}
            aria-label={t("link_address")}
            autoComplete="off"
            enterKeyHint="done"
            inputMode="url"
            onChange={event => {
              setValue(event.target.value);
              setHasError(false);
            }}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                return;
              }
              event.preventDefault();
              save();
            }}
            placeholder="https://"
            value={value}
          />
          <InputGroupAddon align="inline-end">
            {isActive && (
              <TooltipWithContent text={t("link_remove")}>
                <InputGroupButton
                  aria-label={t("link_remove")}
                  onClick={() => {
                    editor
                      .chain()
                      .focus()
                      .extendMarkRange("link")
                      .unsetLink()
                      .run();
                    setIsOpen(false);
                  }}
                  size="icon-xs"
                >
                  <LinkBreakIcon aria-hidden />
                </InputGroupButton>
              </TooltipWithContent>
            )}
            <TooltipWithContent text={t("link_save")}>
              <InputGroupButton
                aria-label={t("link_save")}
                onClick={save}
                size="icon-xs"
              >
                <CheckIcon aria-hidden />
              </InputGroupButton>
            </TooltipWithContent>
          </InputGroupAddon>
        </InputGroup>
        {hasError && (
          <p
            className="text-destructive mt-2 text-xs"
            id={errorId}
            role="alert"
          >
            {t("link_error")}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
};

/** Moves focus between the buttons with the arrow keys, so the row is one Tab stop. */
const onArrowKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
  if (!["ArrowLeft", "ArrowRight", "End", "Home"].includes(event.key)) return;
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
  ];
  const current = buttons.findIndex(
    button => button === document.activeElement,
  );
  if (current === -1) return;
  event.preventDefault();
  const isRtl = getComputedStyle(event.currentTarget).direction === "rtl";
  const forward = event.key === (isRtl ? "ArrowLeft" : "ArrowRight") ? 1 : -1;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? buttons.length - 1
        : (current + forward + buttons.length) % buttons.length;
  for (const button of buttons) button.tabIndex = -1;
  buttons[next].tabIndex = 0;
  buttons[next].focus();
};

export const FormatToolbar = ({ editor }: { editor: Editor }) => {
  const t = useTranslations("@vitnode/chats.composer.format");
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      Object.fromEntries(
        [...FORMATS.map(({ id }) => id), "link"].map(name => [
          name,
          current.isActive(name),
        ]),
      ),
  });

  return (
    <div
      aria-label={t("label")}
      className="no-scrollbar flex items-center gap-0.5 overflow-x-auto overscroll-x-contain border-b px-1.5 py-1 pointer-coarse:gap-2.5"
      onKeyDown={onArrowKeys}
      role="toolbar"
    >
      <TooltipGroup>
        {FORMATS.map(({ icon: Icon, id, isDuotone, toggle }) => (
          <TooltipWithContent key={id} text={t(id)}>
            <Button
              aria-label={t(id)}
              aria-pressed={active[id]}
              className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              onClick={() => toggle(editor)}
              onMouseDown={keepSelection}
              size="icon-sm"
              variant="ghost"
            >
              <Icon aria-hidden weight={isDuotone ? "duotone" : "regular"} />
            </Button>
          </TooltipWithContent>
        ))}
      </TooltipGroup>
      <LinkControl editor={editor} isActive={active.link} />
    </div>
  );
};
