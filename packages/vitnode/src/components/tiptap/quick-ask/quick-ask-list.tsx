import type { Editor } from "@tiptap/react";

import { ArrowBendDownLeftIcon, SparkleIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Kbd } from "@/components/ui/kbd";
import {
  MentionPrompt,
  type PromptSuggestion,
} from "@/components/ui/mention-prompt";
import { usePointerGlide } from "@/components/ui/use-pointer-glide";

import type { QuickAskItem, QuickAskMenu } from "./use-quick-ask-menu";

type OptionProps = React.ComponentProps<"div"> & { item: QuickAskItem };

const QuickAskTile = ({ item, ...props }: OptionProps) => (
  <div
    {...props}
    className={cn(
      "flex h-18 cursor-default flex-col items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-[background-color,scale] duration-150 ease-out select-none motion-safe:not-focus-visible:active:scale-97 motion-reduce:transition-none [&_svg]:size-5",
      props["aria-selected"]
        ? "bg-accent text-accent-foreground"
        : "bg-muted/60",
    )}
  >
    <span aria-hidden="true" className="text-muted-foreground flex">
      {item.kind === "operation" ? item.operation.icon : null}
    </span>
    {item.label}
  </div>
);

const QuickAskRow = ({
  item,
  selection,
  ...props
}: OptionProps & { selection: boolean }) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const isActive = props["aria-selected"] === true;

  return (
    <div
      {...props}
      className={cn(
        "relative isolate flex h-9 shrink-0 cursor-default items-center gap-3 rounded-md px-2.5 text-sm select-none",
        isActive && "text-accent-foreground",
      )}
    >
      {isActive && (
        <span
          aria-hidden="true"
          className="bg-accent absolute inset-0 -z-10 origin-top rounded-[inherit]"
          data-glide
        />
      )}
      <span className="text-muted-foreground flex size-5 shrink-0 items-center justify-center [&_svg]:size-4">
        {item.kind === "custom" ? (
          <SparkleIcon aria-hidden className="text-primary" weight="duotone" />
        ) : item.kind === "operation" ? (
          item.operation.icon
        ) : (
          item.block.icon
        )}
      </span>
      <span className="min-w-0 flex-1 truncate">
        {item.kind === "custom"
          ? t(`custom_row.${selection ? "selection" : "caret"}`, {
              prompt: item.label,
            })
          : item.label}
      </span>
      {isActive ? (
        <ArrowBendDownLeftIcon
          aria-hidden="true"
          className="text-muted-foreground size-3.5"
        />
      ) : null}
    </div>
  );
};

/** The input that filters the list; Enter runs the active option. */
export const QuickAskPrompt = ({
  children,
  editor,
  mentionsEnabled,
  inputRef,
  menu,
  onChoose,
  onFocus,
}: {
  children: React.ReactNode;
  editor: Editor;
  mentionsEnabled?: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  menu: QuickAskMenu;
  onChoose: (item: QuickAskItem | undefined) => void;
  onFocus: () => void;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const { activeItem, optionId, promptKey } = menu;

  const assist = useTranslations("core.global.ai_assist");
  const { allowAsk } = menu;
  // Reuse only member labels already visible in this document. No directory
  // queries, identifiers, or extra document context go into a custom prompt.
  const members = React.useMemo(() => {
    const names = new Set<string>();
    if (allowAsk && mentionsEnabled) {
      editor.state.doc.descendants(node => {
        if (node.type.name !== "mention") return;
        const name: unknown = node.attrs.label;
        if (typeof name === "string" && name.trim()) names.add(name.trim());
      });
    }

    return names;
  }, [allowAsk, editor, mentionsEnabled]);
  const suggestions: PromptSuggestion[] = [];
  if (allowAsk) {
    const assistant = assist("button");
    suggestions.push({
      icon: <SparkleIcon aria-hidden weight="duotone" />,
      label: assistant,
      trigger: "@",
    });
    for (const name of members) {
      if (name !== assistant) suggestions.push({ label: name, trigger: "@" });
    }
  }

  suggestions.push(...menu.commands);
  return (
    <MentionPrompt
      emptyLabel={t("no_matches")}
      fallbackActiveId={activeItem ? optionId(activeItem) : undefined}
      fallbackListId={menu.listId}
      icon={
        <SparkleIcon
          aria-hidden
          className="text-primary size-4 shrink-0"
          weight="duotone"
        />
      }
      inputRef={inputRef}
      label={t(`prompt_label.${promptKey}`)}
      onFocus={onFocus}
      onKeyDown={menu.onKeyDown}
      onSubmit={() => onChoose(activeItem)}
      onValueChange={value => {
        menu.setQuery(value);
        menu.setActive(0);
      }}
      placeholder={t(`prompt.${promptKey}`)}
      suggestions={suggestions}
      value={menu.query}
    >
      {children}
    </MentionPrompt>
  );
};

export const QuickAskList = ({
  menu,
  onChoose,
}: {
  menu: QuickAskMenu;
  onChoose: (item: QuickAskItem) => void;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const { activeIndex, items, optionId, selection, setActive, tileCount } =
    menu;

  const glide = usePointerGlide(menu.listRef);
  const optionProps = (item: QuickAskItem, index: number) => ({
    "aria-selected": index === activeIndex,
    "data-index": index,
    id: optionId(item),
    onClick: () => {
      onChoose(item);
    },
    onMouseDown: (event: React.MouseEvent) => {
      // Keep focus (and the selection) where it is.
      event.preventDefault();
    },
    onMouseMove: () => {
      if (index === activeIndex) return;
      glide.leave();
      setActive(index);
    },
    role: "option" as const,
  });

  return (
    <div
      aria-label={t("actions")}
      className="flex max-h-80 flex-col gap-0.5 overflow-y-auto overscroll-contain border-t p-1.5"
      id={menu.listId}
      ref={menu.listRef}
      role="listbox"
    >
      {tileCount > 0 ? (
        <div
          className="grid shrink-0 grid-cols-2 gap-1.5 pb-1"
          role="presentation"
        >
          {items.slice(0, tileCount).map((item, index) => (
            <QuickAskTile
              {...optionProps(item, index)}
              item={item}
              key={item.id}
            />
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <p className="text-muted-foreground px-2.5 py-3 text-sm" role="status">
          {t("no_matches")}
        </p>
      ) : (
        items.slice(tileCount).map((item, offset) => {
          const index = offset + tileCount;
          const previous = index > tileCount ? items[index - 1] : null;
          const header =
            item.group !== (previous?.group ?? "") ? item.group : "";

          return (
            <React.Fragment key={item.id}>
              {header ? (
                <div
                  className="text-muted-foreground shrink-0 px-2.5 pt-2.5 pb-1 text-xs font-medium"
                  role="presentation"
                >
                  {header}
                </div>
              ) : null}
              <QuickAskRow
                {...optionProps(item, index)}
                item={item}
                selection={selection}
              />
            </React.Fragment>
          );
        })
      )}
    </div>
  );
};

/** The keys the prompt answers to, and what the request may cost. */
export const QuickAskHints = ({
  estimate,
  selection,
}: {
  estimate: null | string;
  selection: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");

  return (
    <div className="text-muted-foreground bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3.5 py-2 text-xs">
      <span className="flex items-center gap-1">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd> {t("hints.navigate")}
      </span>
      <span className="flex items-center gap-1">
        <Kbd>↵</Kbd> {t("hints.run")}
      </span>
      <span className="flex items-center gap-1">
        <Kbd>esc</Kbd> {selection ? t("hints.close") : t("hints.type_slash")}
      </span>
      {estimate ? (
        <span className="ms-auto tabular-nums">
          {t("estimate", { points: estimate })}
        </span>
      ) : null}
    </div>
  );
};
