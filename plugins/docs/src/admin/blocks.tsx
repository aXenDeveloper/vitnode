import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text/document";

import {
  CodeIcon,
  InfoIcon,
  LinkIcon,
  ListNumbersIcon,
  RectangleIcon,
  TabsIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { Editor } from "@vitnode/core/components/ui/editor";
import { Input } from "@vitnode/core/components/ui/input";
import React from "react";
import { useTranslations } from "use-intl";

import { markdownBlocks } from "./markdown";

type EditorInstance = Parameters<
  NonNullable<React.ComponentProps<typeof Editor>["onEditor"]>
>[0];

export interface DocLink {
  href: string;
  title: string;
}

const paragraph = (label: string): RichTextNode => ({
  type: "paragraph",
  content: [{ type: "text", text: label }],
});

const heading = (label: string): RichTextNode => ({
  type: "heading",
  attrs: { level: 3 },
  content: [{ type: "text", text: label }],
});

const link = ({ title, href }: DocLink): RichTextNode => ({
  type: "text",
  text: title,
  marks: [{ type: "link", attrs: { href } }],
});

// Reuse the same schema validated by the Content Engine. Tabs and cards
// remain readable as normal rich text outside the documentation renderer.
export const Blocks = ({
  value,
  onChange,
  links,
}: {
  value: RichTextDocument;
  onChange: (content: RichTextDocument) => void;
  links: DocLink[];
}) => {
  const t = useTranslations("@vitnode/docs.admin");
  const editor = React.useRef<EditorInstance>(null);
  const [dialog, setDialog] = React.useState<"card" | "link" | null>(null);
  const [term, setTerm] = React.useState("");
  const pick = (entry: DocLink) => {
    const node = link(entry);
    editor.current
      ?.chain()
      .focus()
      .insertContent(
        dialog === "link"
          ? node
          : {
              type: "blockquote",
              content: [{ type: "paragraph", content: [node] }],
            },
      )
      .run();
    setDialog(null);
  };
  const blocks = [
    {
      key: "callout" as const,
      Icon: InfoIcon,
      node: { type: "blockquote", content: [paragraph(t("note"))] },
    },
    {
      key: "steps" as const,
      Icon: ListNumbersIcon,
      node: {
        type: "orderedList",
        content: [1, 2].map(n => ({
          type: "listItem",
          content: [paragraph(t("step", { n }))],
        })),
      },
    },
    {
      key: "code" as const,
      Icon: CodeIcon,
      node: { type: "codeBlock", attrs: { language: "typescript" } },
    },
    {
      key: "tabs" as const,
      Icon: TabsIcon,
      node: {
        type: "blockquote",
        content: [
          heading("Bun"),
          paragraph("bun install"),
          heading("pnpm"),
          paragraph("pnpm install"),
        ],
      },
    },
  ];
  const slash = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = editor.current;
    if (
      !current?.isFocused ||
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.shiftKey ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    const { $from, empty } = current.state.selection;
    if (
      !empty ||
      $from.parent.type.name !== "paragraph" ||
      $from.parentOffset !== $from.parent.content.size
    )
      return;
    const command = $from.parent.textContent;
    const template = blocks.find(block => command === "/" + block.key);
    const picker =
      command === "/card" || command === "/cards"
        ? "card"
        : command === "/link"
          ? "link"
          : undefined;
    if (!template && !picker) return;
    event.preventDefault();
    event.stopPropagation();
    const chain = current
      .chain()
      .deleteRange({ from: $from.start(), to: $from.end() });
    if (template) {
      chain.insertContent(template.node).run();
    } else if (picker) {
      chain.run();
      setTerm("");
      setDialog(picker);
    }
  };

  const paste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const current = editor.current;
    if (
      !current?.isFocused ||
      current.isActive("codeBlock") ||
      event.clipboardData.files.length
    )
      return;
    const markdown = event.clipboardData.getData("text/markdown");
    if (!markdown && event.clipboardData.getData("text/html")) return;
    const nodes = markdownBlocks(
      markdown || event.clipboardData.getData("text/plain"),
    );
    if (!nodes || !current.commands.insertContent(nodes)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const results = term
    ? links.filter(entry =>
        (entry.title + " " + entry.href)
          .toLowerCase()
          .includes(term.toLowerCase()),
      )
    : links;

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div
        aria-label={t("blocks")}
        className="flex flex-wrap items-center gap-1 pointer-coarse:gap-y-3"
        role="group"
      >
        {blocks.map(({ key, Icon, node }) => (
          <Button
            key={key}
            title={"/" + key}
            onClick={() =>
              editor.current?.chain().focus().insertContent(node).run()
            }
            size="sm"
            type="button"
            variant="ghost"
          >
            <Icon
              aria-hidden
              weight={key === "code" || key === "steps" ? "regular" : "duotone"}
            />
            {t(key)}
          </Button>
        ))}
        <Button
          onClick={() => {
            setTerm("");
            setDialog("card");
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          <RectangleIcon aria-hidden weight="duotone" />
          {t("card")}
        </Button>
        <Button
          onClick={() => {
            setTerm("");
            setDialog("link");
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          <LinkIcon aria-hidden />
          {t("link")}
        </Button>
      </div>
      <Editor
        aria-label={t("body")}
        className="[&_.ProseMirror]:min-h-72 [&_.ProseMirror]:leading-relaxed"
        disableScroll
        format="json"
        mentions={false}
        onChange={onChange}
        onKeyDownCapture={slash}
        onPasteCapture={paste}
        onEditor={instance => {
          editor.current = instance;
        }}
        uploads={{ session: "admin", contentType: "docs.page", files: true }}
        value={value}
      />
      <Dialog
        onOpenChange={open => {
          if (!open) setDialog(null);
        }}
        open={dialog !== null}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(dialog === "card" ? "card" : "link")}</DialogTitle>
          </DialogHeader>
          <Input
            aria-label={t("find")}
            onChange={event => setTerm(event.target.value)}
            placeholder={t("find")}
            type="search"
            value={term}
          />
          <div className="flex max-h-80 flex-col overflow-y-auto overscroll-contain">
            {results.length ? (
              results.slice(0, 80).map(entry => (
                <button
                  className="hover:bg-muted flex flex-col rounded-md p-3 text-start text-sm wrap-anywhere"
                  key={entry.href}
                  onClick={() => pick(entry)}
                  type="button"
                >
                  {entry.title}
                  <span className="text-muted-foreground">{entry.href}</span>
                </button>
              ))
            ) : (
              <p>{t("no_results")}</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
