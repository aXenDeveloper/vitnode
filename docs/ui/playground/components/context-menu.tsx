import {
  CopyIcon,
  FileTextIcon,
  FolderIcon,
  PushPinIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@vitnode/core/components/ui/context-menu";
import { toast } from "sonner";

import { iconNode } from "../jsx-code";
import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "center" | "end" | "start";
  alignOffset: number;
  checked: boolean;
  disabled: boolean;
  folder: string;
  inset: boolean;
  side: "bottom" | "inline-end" | "inline-start" | "left" | "right" | "top";
  sideOffset: number;
  variant: "default" | "destructive";
}

const file = "forum-rules.pdf";
const folders = ["Documents", "Shared", "Archive"];
const triggerClass =
  "bg-card text-card-foreground data-popup-open:bg-accent data-popup-open:text-accent-foreground flex w-full min-w-0 items-center gap-3 rounded-xl border p-3 shadow-xs";

const copyName = async () => {
  try {
    await navigator.clipboard.writeText(file);
    toast.success("File name copied", { description: file });
  } catch {
    toast.error("Couldn’t copy the file name", {
      description: "Allow clipboard access and try again.",
    });
  }
};

export default definePlayground<Values>({
  initial: {
    align: "start",
    alignOffset: 0,
    checked: true,
    disabled: false,
    folder: folders[0],
    inset: false,
    side: "bottom",
    sideOffset: 4,
    variant: "destructive",
  },
  controls: {
    side: { kind: "select" },
    align: { kind: "select" },
    sideOffset: { kind: "number", min: 0, max: 48, step: 2 },
    alignOffset: { kind: "number", min: -48, max: 48, step: 2 },
    variant: { kind: "select" },
    inset: { kind: "boolean" },
    disabled: { kind: "boolean" },
    checked: { kind: "boolean" },
  },
  render: (values, set) => (
    <div className="flex w-sm min-w-0 flex-col gap-3">
      <ContextMenu>
        <ContextMenuTrigger className={triggerClass} tabIndex={0}>
          <FileTextIcon
            aria-hidden
            className="text-muted-foreground size-7 shrink-0"
            weight="duotone"
          />
          <span className="flex min-w-0 flex-1 flex-col text-start">
            <span className="truncate text-sm font-medium">{file}</span>
            <span className="text-muted-foreground text-xs">
              {values.folder} · 84 KB
            </span>
          </span>
          {values.checked && (
            <PushPinIcon
              aria-hidden
              className="text-muted-foreground size-4 shrink-0"
              weight="duotone"
            />
          )}
        </ContextMenuTrigger>
        <ContextMenuContent
          align={values.align}
          alignOffset={values.alignOffset}
          aria-label="File actions"
          className="w-52"
          side={values.side}
          sideOffset={values.sideOffset}
        >
          <ContextMenuItem
            disabled={values.disabled}
            inset={values.inset}
            onClick={copyName}
          >
            {!values.inset && <CopyIcon aria-hidden weight="duotone" />}
            Copy file name
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <FolderIcon aria-hidden weight="duotone" />
              Move to
            </ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuRadioGroup
                onValueChange={folder => set({ folder })}
                value={values.folder}
              >
                {folders.map(folder => (
                  <ContextMenuRadioItem key={folder} value={folder}>
                    {folder}
                  </ContextMenuRadioItem>
                ))}
              </ContextMenuRadioGroup>
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuCheckboxItem
            checked={values.checked}
            onCheckedChange={checked => set({ checked })}
          >
            <PushPinIcon aria-hidden weight="duotone" />
            Pin file
          </ContextMenuCheckboxItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            disabled={values.folder === "Trash"}
            onClick={() => set({ folder: "Trash" })}
            variant={values.variant}
          >
            <TrashIcon aria-hidden weight="duotone" />
            Move to trash
            <ContextMenuShortcut>⌘⌫</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <span className="text-muted-foreground text-center text-sm leading-relaxed text-pretty">
        Right-click or long-press the file, or focus it and press Shift+F10.
      </span>
    </div>
  ),
  code: values => ({
    name: "ContextMenu",
    children: [
      {
        name: "ContextMenuTrigger",
        props: { className: triggerClass, tabIndex: 0 },
        children: [iconNode("FileTextIcon"), file],
      },
      {
        name: "ContextMenuContent",
        props: {
          "aria-label": "File actions",
          className: "w-52",
          side: unlessDefault(values.side, "bottom"),
          align: unlessDefault(values.align, "start"),
          sideOffset: unlessDefault(values.sideOffset, 4),
          alignOffset: unlessDefault(values.alignOffset, 0),
        },
        children: [
          {
            name: "ContextMenuItem",
            props: {
              inset: values.inset,
              disabled: values.disabled,
              onClick: { expression: "copyName" },
            },
            children: [!values.inset && iconNode("CopyIcon"), "Copy file name"],
          },
          {
            name: "ContextMenuSub",
            children: [
              {
                name: "ContextMenuSubTrigger",
                children: [iconNode("FolderIcon"), "Move to"],
              },
              {
                name: "ContextMenuSubContent",
                children: [
                  {
                    name: "ContextMenuRadioGroup",
                    props: {
                      value: { expression: "folder" },
                      onValueChange: { expression: "setFolder" },
                    },
                    children: folders.map(folder => ({
                      name: "ContextMenuRadioItem",
                      props: { value: folder },
                      children: [folder],
                    })),
                  },
                ],
              },
            ],
          },
          {
            name: "ContextMenuCheckboxItem",
            props: {
              checked: { expression: "pinned" },
              onCheckedChange: { expression: "setPinned" },
            },
            children: [iconNode("PushPinIcon"), "Pin file"],
          },
          { name: "ContextMenuSeparator" },
          {
            name: "ContextMenuItem",
            props: {
              disabled: { expression: "folder === 'Trash'" },
              onClick: { expression: "() => setFolder('Trash')" },
              variant: unlessDefault(values.variant, "default"),
            },
            children: [
              iconNode("TrashIcon"),
              "Move to trash",
              { name: "ContextMenuShortcut", children: ["⌘⌫"] },
            ],
          },
        ],
      },
    ],
  }),
});
