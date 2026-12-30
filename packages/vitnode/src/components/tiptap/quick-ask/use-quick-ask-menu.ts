import React from "react";
import { useTranslations } from "use-intl";

import type { PromptSuggestion } from "@/components/ui/mention-prompt";

import {
  BLOCK_COMMAND_GROUPS,
  BLOCK_COMMANDS,
  type BlockCommand,
  matchBlockCommands,
} from "../block-commands";
import {
  CARET_GROUPS,
  CARET_TILES,
  isQuickAskRequestAllowed,
  type QuickAskOperation,
  SELECTION_GROUPS,
  SELECTION_TILES,
} from "./quick-ask-actions";

/** The AI actions the writer may run. */
export interface QuickAskAvailable {
  ask: boolean;
  rewrite: boolean;
}

export type QuickAskItem =
  | {
      block: BlockCommand;
      group: string;
      id: string;
      kind: "block";
      label: string;
    }
  | { group: string; id: string; kind: "custom"; label: string }
  | {
      group: string;
      id: string;
      kind: "operation";
      label: string;
      operation: QuickAskOperation;
    };

/**
 * The AI actions matching `query`. Unfiltered, the two headline actions come
 * apart as `tiles`, which render above the list.
 */
const useOperationItems = ({
  available,
  query,
  selection,
}: {
  available: QuickAskAvailable;
  query: string;
  selection: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const isAllowed = (operation: QuickAskOperation) =>
    isQuickAskRequestAllowed({ kind: "operation", operation }, available);
  const toItem = (
    operation: QuickAskOperation,
    group: string,
  ): QuickAskItem => ({
    group,
    id: operation.id,
    kind: "operation",
    label: t(`operation.${operation.id}`),
    operation,
  });
  const q = query.trim().toLowerCase();

  const headline = q ? [] : selection ? SELECTION_TILES : CARET_TILES;
  const tiles = headline.filter(isAllowed);
  const tiled = new Set(tiles);
  const commands: PromptSuggestion[] = [];
  const listed: QuickAskItem[] = [];
  for (const group of selection ? SELECTION_GROUPS : CARET_GROUPS) {
    const heading = t(`groups.${group.id}`);
    for (const operation of group.operations) {
      if (!isAllowed(operation)) continue;
      if (available.ask)
        commands.push({
          group: heading,
          icon: operation.icon,
          keywords: operation.keywords,
          label: t(`operation.${operation.id}`),
          trigger: "/",
        });
      if (tiled.has(operation)) continue;
      const item = toItem(operation, heading);
      if (
        item.label.toLowerCase().includes(q) ||
        operation.keywords.includes(q)
      )
        listed.push(item);
    }
  }

  return {
    commands,
    listed,
    tiles: tiles.map(operation => toItem(operation, "")),
  };
};

/** The editor's block commands matching `query`, group by group. */
const useBlockItems = ({
  enabled,
  query,
}: {
  enabled: boolean;
  query: string;
}): QuickAskItem[] => {
  const t = useTranslations("core.global.editor.blocks");
  if (!enabled) return [];
  const blocks = matchBlockCommands({
    commands: BLOCK_COMMANDS,
    getTitle: block => t(`${block.id}.title`),
    query,
  });

  return BLOCK_COMMAND_GROUPS.flatMap(group =>
    blocks
      .filter(block => block.group === group)
      .map(block => ({
        block,
        group: t(`groups.${group}`),
        id: block.id,
        kind: "block" as const,
        label: t(`${block.id}.title`),
      })),
  );
};

/** Which wording of the prompt fits what can be asked from here. */
const promptKeyOf = (
  selection: boolean,
  available: QuickAskAvailable,
): "blocks" | "caret" | "selection" => {
  if (selection) return "selection";

  return available.ask ? "caret" : "blocks";
};

/**
 * The prompt's text and the list it filters: AI actions, at the caret also the
 * block commands, and last the text itself as a free request. Arrow keys move
 * the active option while focus stays in the prompt.
 */
export const useQuickAskMenu = ({
  available,
  onBackspaceOut,
  selection,
}: {
  available: QuickAskAvailable;
  /** Backspace in the empty prompt at the caret. */
  onBackspaceOut: () => void;
  selection: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const listRef = React.useRef<HTMLDivElement>(null);
  const baseId = React.useId();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const { commands, listed, tiles } = useOperationItems({
    available,
    query,
    selection,
  });
  const blocks = useBlockItems({ enabled: !selection, query });

  const items = [...tiles, ...listed, ...blocks];
  const prompt = query.trim();
  // A matching action or block wins Enter; free text falls through to the AI.
  if (prompt && available.ask) {
    items.push({
      group: items.length === 0 ? "" : t("or_ask"),
      id: "custom",
      kind: "custom",
      label: prompt,
    });
  }
  const tileCount = tiles.length;
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));

  const step = (delta: number) => {
    if (items.length === 0) return;
    const next = (activeIndex + delta + items.length) % items.length;
    setActive(next);
    listRef.current
      ?.querySelector(`[data-index="${next}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      step(event.key === "ArrowDown" ? 1 : -1);
    } else if (
      tileCount === 2 &&
      activeIndex < tileCount &&
      (event.key === "ArrowRight" || event.key === "ArrowLeft")
    ) {
      event.preventDefault();
      setActive(activeIndex === 0 ? 1 : 0);
    } else if (event.key === "Backspace" && !query && !selection) {
      // Like deleting the "/".
      event.preventDefault();
      onBackspaceOut();
    }
  };

  return {
    activeIndex,
    allowAsk: available.ask,
    commands,
    activeItem: items.at(activeIndex),
    items,
    listId: `${baseId}-list`,
    listRef,
    onKeyDown,
    optionId: (item: QuickAskItem) => `${baseId}-${item.id}`,
    promptKey: promptKeyOf(selection, available),
    query,
    selection,
    setActive,
    setQuery,
    tileCount,
  };
};

export type QuickAskMenu = ReturnType<typeof useQuickAskMenu>;
