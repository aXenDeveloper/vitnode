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
import { cn } from "cn";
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

interface Card {
  description?: string;
  icon: NavigationIcon;
  id: string;
  isAction?: boolean;
  isCustom?: boolean;
  isUsed?: boolean;
  pick: AddPick;
  title: string;
}

interface Section {
  cards: Card[];
  description?: string;
  id: string;
  title: string;
}

const matches = (card: Card, query: string) => {
  const q = query.trim().toLocaleLowerCase();

  return (
    q === "" ||
    `${card.title} ${card.description ?? ""}`.toLocaleLowerCase().includes(q)
  );
};

const unpickedCardStyle = (card: Card, disabled: boolean) =>
  card.isCustom
    ? cn("border-dashed", !disabled && "hover:bg-accent")
    : cn("bg-card", !disabled && "hover:border-foreground/15");

const PickCard = ({
  card,
  isDisabled,
  isPicked,
  onToggle,
}: {
  card: Card;
  isDisabled: boolean;
  isPicked: boolean;
  onToggle: () => void;
}) => {
  const t = useTranslations("admin.system.navigation.picker");
  const Icon = card.icon;

  return (
    <button
      aria-disabled={isDisabled || undefined}
      aria-pressed={isPicked}
      className={cn(
        "relative flex min-h-20 items-start gap-3 rounded-xl border p-3 text-start",
        "transition-[background-color,border-color,scale] duration-150 ease-out",
        "focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        isPicked
          ? "border-primary bg-primary/5 ring-primary ring-1"
          : unpickedCardStyle(card, isDisabled),
        isDisabled
          ? "cursor-not-allowed opacity-50"
          : "motion-safe:active:scale-97",
      )}
      onClick={() => {
        if (!isDisabled) onToggle();
      }}
      type="button"
    >
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg transition-colors duration-150 ease-out",
          isPicked && "bg-primary text-primary-foreground",
          !isPicked &&
            (card.isCustom ? "bg-primary/10 text-primary" : "bg-muted"),
        )}
      >
        <Icon aria-hidden="true" className="size-4" weight="duotone" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 pe-6">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium">{card.title}</span>
          {card.isAction ? (
            <Badge variant="secondary">
              <RowsIcon aria-hidden="true" weight="duotone" />
              {t("action")}
            </Badge>
          ) : null}
        </span>
        {card.description ? (
          <span className="text-muted-foreground line-clamp-3 text-sm leading-relaxed">
            {card.description}
          </span>
        ) : null}
        {card.isUsed ? (
          <span className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
            <CheckIcon aria-hidden="true" className="size-3.5" />
            {t("in_menu")}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "absolute end-3 top-3 grid size-5 place-items-center rounded-full border transition-colors duration-150 ease-out",
          isPicked
            ? "bg-primary border-primary text-primary-foreground"
            : "border-foreground/20",
        )}
      >
        {isPicked ? (
          <CheckIcon
            aria-hidden
            className="motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-60 ease-fluid size-3 motion-safe:duration-150"
          />
        ) : null}
      </span>
    </button>
  );
};

/**
 * The one way to add rows to a navigation list: a dialog of cards to pick -
 * **Custom link** first, then the pages and features the site and its
 * plugins offer (one section per plugin), and in the bottom bar the header
 * links to copy - and one button that adds every picked card at once. The
 * footer counts the picks against the room left (`capacity`), and cards that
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

  const custom: Card = {
    description: t("custom_desc"),
    icon: PencilLineIcon,
    id: "custom",
    isCustom: true,
    pick: { type: "custom" },
    title: t("custom"),
  };
  const sections: Section[] = [
    { cards: [custom], id: "custom", title: t("section_own") },
    ...catalog.groups.map(group => ({
      cards: group.options
        .filter(option => includeActions || !option.isAction)
        .map((option): Card => ({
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
      cards: (copyFromHeader ?? []).map((link): Card => ({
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
  ].filter(section => section.cards.length > 0);
  const byId = new Map(
    sections.flatMap(section => section.cards).map(card => [card.id, card]),
  );
  // Custom link stays listed whatever is typed: it is the way out of a search.
  const shown = sections
    .map(section => ({
      ...section,
      cards: section.cards.filter(
        card => card.isCustom === true || matches(card, query),
      ),
    }))
    .filter(section => section.cards.length > 0);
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
          {shown.map(section => (
            <section
              aria-label={section.title}
              className="flex flex-col gap-2"
              key={section.id}
            >
              <div className="flex flex-col gap-0.5">
                <h3 className="text-muted-foreground text-xs font-medium">
                  {section.title}
                </h3>
                {section.description ? (
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {section.description}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {section.cards.map(card => {
                  const isPicked = pickedIds.has(card.id);

                  return (
                    <PickCard
                      card={card}
                      isDisabled={!isPicked && isFull}
                      isPicked={isPicked}
                      key={card.id}
                      onToggle={() => {
                        togglePick(card.id);
                      }}
                    />
                  );
                })}
              </div>
            </section>
          ))}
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
                  const card = byId.get(id);

                  return card ? [card.pick] : [];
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
