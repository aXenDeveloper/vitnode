import {
  MagnifyingGlassMinusIcon,
  CheckIcon,
  CopyIcon,
  EraserIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  PencilLineIcon,
  PlusIcon,
  RowsIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavigationIcon } from "@/lib/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyMessage } from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { TreeView } from "@/components/ui/tree-view";
import { lineIcon } from "@/lib/line-icon";

import type { AddPick } from "./navigation-model";

import { useNavItemCatalog } from "./navigation-items";

const LinkLineIcon = lineIcon(LinkIcon);

/** A header row the bottom bar's dialog can copy as a shortcut. */
export interface CopyableHeaderLink {
  href?: string;
  icon?: NavigationIcon;
  id: string;
  name: string;
}

interface Choice {
  description?: string;
  icon: NavigationIcon;
  id: string;
  isAction?: boolean;
  isUsed?: boolean;
  pick: AddPick;
  title: string;
}

interface Section {
  choices: Choice[];
  description?: string;
  id: string;
  title: string;
}

const matches = (choice: Choice, query: string) => {
  const q = query.trim().toLocaleLowerCase();

  return (
    q === "" ||
    `${choice.title} ${choice.description ?? ""}`
      .toLocaleLowerCase()
      .includes(q)
  );
};

const PickLabel = ({ choice }: { choice: Choice }) => {
  const t = useTranslations("admin.system.navigation.picker");

  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {choice.title}
      {choice.isAction ? (
        <Badge variant="secondary">
          <RowsIcon aria-hidden="true" weight="duotone" />
          {t("action")}
        </Badge>
      ) : null}
      {choice.isUsed ? (
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          <CheckIcon aria-hidden="true" className="size-3.5" />
          {t("in_menu")}
        </span>
      ) : null}
    </span>
  );
};

/**
 * The one way to add rows to a navigation list: a tree of links to pick -
 * **Custom link** first, then the pages and features the site and its
 * plugins offer (one section per plugin), and in the bottom bar the header
 * links to copy - and one button that adds every picked link at once. The
 * footer counts the picks against the room left (`capacity`), and links that
 * would not fit are disabled. `onAdd` runs once the dialog has closed, so the
 * editor can move focus to what it added.
 */
export const AddDialog = ({
  capacity,
  children,
  copyFromHeader,
  includeActions,
  maxSlots,
  onAdd,
  title,
  trigger,
  usedKeys,
}: {
  /** How many more rows fit in the list being added to. `0` disables the trigger. */
  capacity: number;
  /** The trigger's icon and label. */
  children: React.ReactNode;
  /** Header links the bottom bar can copy as independent shortcuts. */
  copyFromHeader?: CopyableHeaderLink[];
  /** Actions (like notifications) fit only the bottom bar. */
  includeActions: boolean;
  /** A list with a few fixed slots (the bottom bar): the footer counts them. */
  maxSlots?: number;
  /** The picks, in the order they were picked. */
  onAdd: (picks: AddPick[]) => void;
  /** The dialog's heading, such as "Add to the header". */
  title: string;
  trigger: React.ReactElement;
  /** Items already in the list, marked "In the menu". */
  usedKeys: ReadonlySet<string>;
}) => {
  const t = useTranslations("admin.system.navigation.picker");
  const tMobile = useTranslations("admin.system.navigation.mobile");
  const catalog = useNavItemCatalog();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  const added = React.useRef<AddPick[] | null>(null);

  const custom: Choice = {
    description: t("custom_desc"),
    icon: PencilLineIcon,
    id: "custom",
    pick: { type: "custom" },
    title: t("custom"),
  };
  const sections: Section[] = [
    { choices: [custom], id: "custom", title: t("section_own") },
    ...catalog.groups.map(group => ({
      choices: group.options
        .filter(option => includeActions || !option.isAction)
        .map((option): Choice => ({
          ...(option.description ? { description: option.description } : {}),
          icon: option.icon ?? LinkLineIcon,
          id: option.key,
          isAction: option.isAction,
          isUsed: usedKeys.has(option.key),
          pick: { ref: option.ref, type: "item" },
          title: option.title,
        })),
      id: group.pluginId,
      title: group.title,
    })),
    {
      choices: (copyFromHeader ?? []).map((link): Choice => ({
        ...(link.href ? { description: link.href } : {}),
        icon: link.icon ?? CopyIcon,
        id: `header:${link.id}`,
        pick: { id: link.id, type: "copy" },
        title: link.name,
      })),
      description: tMobile("pick_desc"),
      id: "header",
      title: tMobile("pick_title"),
    },
  ].filter(section => section.choices.length > 0);
  const byId = new Map(
    sections
      .flatMap(section => section.choices)
      .map(choice => [choice.id, choice]),
  );
  // Custom link stays listed whatever is typed: it is the way out of a search.
  const shown = sections
    .map(section => ({
      ...section,
      choices: section.choices.filter(
        choice => choice.id === "custom" || matches(choice, query),
      ),
    }))
    .filter(section => section.choices.length > 0);
  const hasResults = shown.some(section => section.id !== "custom");
  const isFull = picked.length >= capacity;
  const pickedIds = new Set(picked);
  const togglePick = (id: string) => {
    setPicked(current =>
      current.includes(id)
        ? current.filter(pickedId => pickedId !== id)
        : [...current, id],
    );
  };

  let status = t("status_none");
  if (maxSlots !== undefined) {
    status = isFull
      ? t("status_full_bar")
      : t("status_slots", { left: capacity - picked.length, max: maxSlots });
  } else if (isFull) status = t("status_full");
  else if (picked.length > 0) {
    status = t("status_picked", { count: picked.length });
  }

  return (
    <Dialog
      onOpenChange={next => {
        if (next) {
          added.current = null;
          setQuery("");
          setPicked([]);
        }
        setOpen(next);
      }}
      onOpenChangeComplete={isOpen => {
        if (isOpen || !added.current) return;
        const picks = added.current;
        added.current = null;
        onAdd(picks);
      }}
      open={open}
    >
      <DialogTrigger disabled={capacity <= 0} render={trigger}>
        {children}
      </DialogTrigger>
      <DialogContent
        className="flex flex-col gap-0 p-0 sm:max-w-2xl"
        finalFocus={() => added.current === null}
      >
        <DialogHeader className="shrink-0 p-5 pe-14 pb-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("dialog_desc")}</DialogDescription>
        </DialogHeader>

        <div className="shrink-0 border-b px-5 pb-4">
          <InputGroup>
            <InputGroupAddon>
              <MagnifyingGlassIcon aria-hidden="true" weight="duotone" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={t("search")}
              autoComplete="off"
              onChange={event => {
                setQuery(event.target.value);
              }}
              placeholder={t("search")}
              type="search"
              value={query}
            />
          </InputGroup>
        </div>

        <div className="flex max-h-112 min-h-40 flex-col gap-5 overflow-y-auto overscroll-contain p-5">
          <TreeView
            aria-label={title}
            defaultExpanded
            items={shown.map(section => ({
              children: section.choices.map(choice => {
                const Icon = choice.icon;

                return {
                  description: choice.description,
                  disabled: isFull && !pickedIds.has(choice.id),
                  icon: (
                    <span className="bg-muted text-muted-foreground grid size-8 place-items-center rounded-lg">
                      <Icon
                        aria-hidden="true"
                        className="size-4"
                        weight="duotone"
                      />
                    </span>
                  ),
                  id: choice.id,
                  label: <PickLabel choice={choice} />,
                };
              }),
              description: section.description,
              id: `section:${section.id}`,
              label: section.title,
            }))}
            multiple
            onSelect={togglePick}
            query={query.trim()}
            selectedIds={picked}
          />
          {hasResults ? null : (
            <EmptyMessage
              illustration="search"
              icon={<MagnifyingGlassMinusIcon aria-hidden weight="duotone" />}
              role="status"
            >
              {t("no_results", { query: query.trim() })}
            </EmptyMessage>
          )}
        </div>

        <div className="bg-muted/40 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-b-md border-t px-5 py-3">
          <p
            aria-live="polite"
            className="text-muted-foreground text-sm tabular-nums"
          >
            {status}
          </p>
          <div className="ms-auto flex items-center gap-2">
            {picked.length > 0 ? (
              <Button
                onClick={() => {
                  setPicked([]);
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                <EraserIcon aria-hidden="true" weight="duotone" />
                {t("clear")}
              </Button>
            ) : null}
            <Button
              disabled={picked.length === 0}
              onClick={() => {
                added.current = picked.flatMap(id => {
                  const choice = byId.get(id);

                  return choice ? [choice.pick] : [];
                });
                setOpen(false);
              }}
              type="button"
            >
              <PlusIcon aria-hidden="true" />
              {t("add")}
              <SlidingNumber value={picked.length} />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
