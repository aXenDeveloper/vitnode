import type {
  SiteNavigationIssue,
  SiteNavigationItemRef,
} from "@vitnode/api/lib/site-navigation";

import {
  TreeStructureIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CursorClickIcon,
  DeviceMobileIcon,
  LinkIcon,
  ListIcon,
  ListPlusIcon,
  MonitorIcon,
  PlusIcon,
  TextIndentIcon,
  TextOutdentIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  resolveSiteNavigationText,
  SITE_NAVIGATION_LIMITS,
  siteNavigationItemKey,
} from "@vitnode/api/lib/site-navigation";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import { EmptyMessage } from "@/components/ui/empty";
import { revealWhenRendered } from "@/lib/dnd/reveal";
import { lineIcon } from "@/lib/line-icon";
import { navigationIconOf } from "@/lib/navigation-icons";
import { getVitNodeConfig } from "@/vitnode.config";

import type {
  AddPick,
  DraftChild,
  DraftHeaderItem,
  DraftLink,
  HeaderTreeRow,
  NavigationDraft,
  NavigationRowRef,
} from "./navigation-model";
import type { RowReorderControls } from "./navigation-rows";

import { useGeneralLanguage } from "../general/preview-language";
import { AddDialog } from "./navigation-add-dialog";
import {
  NavigationHrefField,
  NavigationIconField,
  NavigationNewTabField,
  NavigationTextField,
  useIssueMessage,
} from "./navigation-fields";
import { useNavItemCatalog } from "./navigation-items";
import {
  addDraftChildren,
  asDraftChild,
  barRoom,
  childRoom,
  copyableHeaderLinks,
  dropHeaderRow,
  findDraftRow,
  hasDestination,
  headerRoom,
  issuesAt,
  moveItem,
  nestHeaderRow,
  removeDraftRow,
  rowIdOf,
  rowsOfPicks,
  shortcutOf,
  unnestHeaderRow,
  updateDraftRow,
} from "./navigation-model";
import { NavigationPresentationField } from "./navigation-presentation";
import { SortableRows } from "./navigation-rows";
import { SortableHeaderTree } from "./navigation-tree";
import { useSkipFlipFromKeyboard } from "./use-flip-rows";

const LinkLineIcon = lineIcon(LinkIcon);
const ListLineIcon = lineIcon(ListIcon);
const ArrowUpLineIcon = lineIcon(ArrowUpIcon);

type Path = readonly (number | string)[];

/**
 * A row's name in the preview language: its own label, else its plugin
 * item's title, else "Untitled link".
 */
const useRowName = () => {
  const t = useTranslations("admin.system.navigation.row");
  const { language } = useGeneralLanguage();
  const { defaultLocale } = getVitNodeConfig().i18n;
  const catalog = useNavItemCatalog();

  return (link: Pick<DraftLink, "item" | "label">) =>
    resolveSiteNavigationText(link.label, {
      defaultLocale,
      locale: language,
    }) ||
    ((link.item ? catalog.find(link.item)?.title : undefined) ?? t("untitled"));
};

/** A row's icon: its own catalog icon, else its plugin item's. */
const useRowIcon = () => {
  const catalog = useNavItemCatalog();

  return (link: Pick<DraftLink, "icon" | "item">) =>
    navigationIconOf(link.icon) ??
    (link.item ? catalog.find(link.item)?.icon : undefined);
};

/**
 * Selects what was just added: the custom link, whose label and address come
 * next (focus goes to its first field), else the last row added.
 */
const selectAdded = (
  rows: readonly DraftLink[],
  select: (id: string) => void,
) => {
  const target = rows.find(row => row.item === null) ?? rows.at(-1);
  if (!target) return;
  select(target.id);
  if (target.item) focusRow(target.id);
  else focusInspector();
};

const parentOf = (header: readonly DraftHeaderItem[], id: string) =>
  header.find(item => item.items.some(child => child.id === id));

const headerRefOf = (
  header: readonly DraftHeaderItem[],
  id: string,
): NavigationRowRef => {
  const parent = parentOf(header, id);

  return parent
    ? { childId: id, kind: "child", parentId: parent.id }
    : { id, kind: "header" };
};

const usedItemKeys = (links: readonly DraftLink[]): ReadonlySet<string> =>
  new Set(
    links.flatMap(link =>
      link.item ? [siteNavigationItemKey(link.item)] : [],
    ),
  );

/**
 * Where a picked item comes from, in place of the destination field: its
 * plugin and where it goes, or that its plugin is gone.
 */
const ItemSource = ({ item }: { item: SiteNavigationItemRef }) => {
  const t = useTranslations("admin.system.navigation.picker");
  const option = useNavItemCatalog().find(item);

  if (!option) {
    return (
      <Alert variant="warning">
        <WarningCircleIcon aria-hidden="true" weight="duotone" />
        <AlertTitle>{t("unavailable.title")}</AlertTitle>
        <AlertDescription>
          {t("unavailable.desc", { plugin: item.pluginId })}
        </AlertDescription>
      </Alert>
    );
  }
  const Icon = option.icon ?? LinkLineIcon;

  return (
    <div className="bg-muted/50 flex items-start gap-3 rounded-lg border p-3">
      <Icon
        aria-hidden="true"
        className="text-muted-foreground mt-0.5 size-4 shrink-0"
        weight="duotone"
      />
      <div className="flex min-w-0 flex-col gap-0.5 text-sm leading-relaxed">
        <span className="font-medium">
          {t("source", { plugin: option.pluginTitle, title: option.title })}
        </span>
        <span className="text-muted-foreground">
          {option.href
            ? t("source_link", { href: option.href })
            : t("source_action")}
        </span>
      </div>
    </div>
  );
};

/**
 * How many problems lie at or inside `path`. "Still empty" problems count
 * only after a save attempt, so a row just added is not marked straight away.
 */
const problemsWithin = (
  issues: readonly SiteNavigationIssue[],
  path: Path,
  submitted: boolean,
) =>
  issues.filter(
    issue =>
      issue.path.length >= path.length &&
      path.every((part, index) => issue.path[index] === part) &&
      (submitted ||
        (issue.code !== "label_required" && issue.code !== "href_empty")),
  ).length;

/** Focuses the selection button of the row `id` once it has rendered. */
const focusRow = (id: string) => {
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLElement>(
        `[data-row-id="${CSS.escape(id)}"] [data-row-select]`,
      )
      ?.focus();
  });
};

/** Focuses the inspector's first field once it shows the new row. */
const focusInspector = () => {
  requestAnimationFrame(() => {
    document
      // Not a language picker's hidden form input, which hands focus to its
      // trigger.
      .querySelector<HTMLElement>(
        "[data-navigation-inspector] input:not([aria-hidden='true'])",
      )
      ?.focus();
  });
};

/** List-level problems (too many rows), shown above the list. */
const ListIssues = ({ issues }: { issues: readonly SiteNavigationIssue[] }) => {
  const issueMessage = useIssueMessage();
  if (issues.length === 0) return null;

  return (
    <div
      className="text-destructive flex flex-col gap-1 px-2 text-sm"
      role="alert"
    >
      {[...new Set(issues.map(issueMessage))].map(message => (
        <p key={message}>{message}</p>
      ))}
    </div>
  );
};

const RowIcon = ({
  fallback,
  icon,
}: {
  fallback: typeof LinkIcon;
  icon: ReturnType<typeof navigationIconOf>;
}) => {
  const Icon = icon ?? fallback;

  return (
    <Icon
      aria-hidden="true"
      className="text-muted-foreground size-4 shrink-0"
      weight="duotone"
    />
  );
};

const RemoveRowButton = ({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) => {
  const t = useTranslations("admin.system.navigation.row");

  return (
    <Button
      aria-label={t("remove", { name })}
      onClick={onRemove}
      size="icon-sm"
      type="button"
      variant="destructive"
    >
      <TrashIcon aria-hidden="true" weight="duotone" />
    </Button>
  );
};

interface TreeContext {
  issues: readonly SiteNavigationIssue[];
  onHover: (id: null | string) => void;
  /** Removes the row (a header row with its dropdown links) and selects its neighbour. */
  onRemove: (ref: NavigationRowRef) => void;
  onSelect: (ref: NavigationRowRef) => void;
  selected: NavigationRowRef | null;
  submitted: boolean;
}

/**
 * One row of the tree: drag handle, icon, name and destination (the button
 * that selects it), problem marker and, on the selected row, "Move up" and
 * "Move down" for anyone who can't drag. Hovering or focusing it lights its
 * link in the preview.
 */
const TreeRow = ({
  children,
  controls,
  isDragging,
  isDropdown,
  layoutLabel,
  link,
  path,
  rowRef,
  tree,
}: {
  children?: React.ReactNode;
  controls: RowReorderControls;
  isDragging: boolean;
  isDropdown?: boolean;
  layoutLabel?: string;
  link: DraftLink;
  path: Path;
  rowRef: NavigationRowRef;
  tree: TreeContext;
}) => {
  const t = useTranslations("admin.system.navigation.row");
  const tPicker = useTranslations("admin.system.navigation.picker");
  const nameOf = useRowName();
  const iconOf = useRowIcon();
  const catalog = useNavItemCatalog();
  const option = link.item ? catalog.find(link.item) : undefined;
  let destination = link.href;
  if (link.item)
    destination = option?.pluginTitle ?? tPicker("unavailable.title");
  const isSelected =
    tree.selected !== null && rowIdOf(tree.selected) === link.id;
  const problems = problemsWithin(tree.issues, path, tree.submitted);

  return (
    <div
      className={cn(
        "rounded-lg",
        isDragging && "bg-background ring-border shadow-lg ring-1",
      )}
    >
      <div
        className={cn(
          "ease-fluid flex items-center gap-1 rounded-md pe-1 transition-[background-color,box-shadow] duration-150 motion-reduce:transition-none",
          isSelected
            ? "bg-accent text-accent-foreground ring-border ring-1 ring-inset"
            : "hover:bg-accent/60 hover:text-accent-foreground",
        )}
        onBlur={() => {
          tree.onHover(null);
        }}
        onFocus={() => {
          tree.onHover(link.id);
        }}
        onMouseEnter={() => {
          tree.onHover(link.id);
        }}
        onMouseLeave={() => {
          tree.onHover(null);
        }}
      >
        {controls.handle}
        <button
          aria-current={isSelected || undefined}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-md text-start text-sm focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
          data-row-select=""
          onClick={() => {
            tree.onSelect(rowRef);
          }}
          type="button"
        >
          <RowIcon
            fallback={isDropdown ? ListLineIcon : LinkLineIcon}
            icon={iconOf(link)}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{nameOf(link)}</span>
            {layoutLabel ? (
              <span className="text-muted-foreground truncate text-xs">
                {layoutLabel}
              </span>
            ) : null}
          </span>
          {isSelected ? null : (
            <span
              className={cn(
                "ms-auto hidden max-w-32 truncate text-xs sm:inline",
                link.item && !option
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {destination}
            </span>
          )}
        </button>
        {problems > 0 ? (
          <span className="text-destructive flex shrink-0 items-center px-1">
            <WarningCircleIcon
              aria-hidden="true"
              className="size-4"
              weight="duotone"
            />
            <span className="sr-only">
              {t("problems", { count: problems })}
            </span>
          </span>
        ) : null}
        {isSelected ? (
          <span className="flex shrink-0 items-center gap-0.5">
            {controls.moveButtons}
            <RemoveRowButton
              name={nameOf(link)}
              onRemove={() => {
                tree.onRemove(rowRef);
              }}
            />
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
};

const SectionHead = ({
  count,
  hasIssues,
  icon: Icon,
  title,
}: {
  count: string;
  hasIssues: boolean;
  icon: typeof MonitorIcon;
  title: string;
}) => {
  const t = useTranslations("admin.system.navigation.tree");

  return (
    <CardHeader>
      <CardIcon>
        <Icon aria-hidden="true" weight="duotone" />
      </CardIcon>
      <CardTitle render={<h2 />}>{title}</CardTitle>
      <CardAction>
        {hasIssues ? (
          <>
            <WarningCircleIcon
              aria-hidden="true"
              className="text-destructive size-4"
              weight="duotone"
            />
            <span className="sr-only">{t("has_errors")}</span>
          </>
        ) : null}
        <span className="text-muted-foreground text-xs tabular-nums">
          {count}
        </span>
      </CardAction>
    </CardHeader>
  );
};

/** Focuses the move button `kind` of the row `id` after it moved, or its handle. */
const focusMove = (id: string, kind: string) => {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(
      `[data-row-id="${CSS.escape(id)}"]`,
    );
    const button = row?.querySelector<HTMLButtonElement>(
      `[data-move="${kind}"]`,
    );
    (button && !button.disabled
      ? button
      : row?.querySelector<HTMLElement>("[data-drag-handle]")
    )?.focus();
  });
};

/**
 * The selected header row's moves for anyone who can't drag: up and down
 * among its siblings, into the dropdown of the link above, out of its
 * dropdown.
 */
const HeaderRowMoves = ({
  draft,
  onChange,
  onSelect,
  row,
}: {
  draft: NavigationDraft;
  onChange: (draft: NavigationDraft) => void;
  onSelect: TreeContext["onSelect"];
  row: HeaderTreeRow;
}) => {
  const t = useTranslations("admin.system.navigation.row");
  const nameOf = useRowName();
  const name = nameOf(row.link);
  const parent = parentOf(draft.header, row.id);
  const siblings = parent ? parent.items : draft.header;
  const index = siblings.findIndex(item => item.id === row.id);
  const above = parent ? undefined : draft.header[index - 1];
  const nested = nestHeaderRow(draft.header, row.id);
  const unnested = unnestHeaderRow(draft.header, row.id);
  const setHeader = (header: DraftHeaderItem[], kind: string) => {
    onChange({ ...draft, header });
    if (kind === "in" || kind === "out") onSelect(headerRefOf(header, row.id));
    focusMove(row.id, kind);
  };
  const move = (to: number, kind: "down" | "up") => {
    setHeader(
      parent
        ? draft.header.map(item =>
            item.id === parent.id
              ? { ...item, items: moveItem(item.items, index, to) }
              : item,
          )
        : moveItem(draft.header, index, to),
      kind,
    );
  };
  const skipFromKeyboard = useSkipFlipFromKeyboard();
  const button = (
    kind: string,
    label: string,
    Icon: typeof ArrowUpIcon,
    disabled: boolean,
    onClick: () => void,
  ) => (
    <Button
      aria-label={label}
      data-move={kind}
      disabled={disabled}
      onClick={event => {
        skipFromKeyboard(event);
        onClick();
      }}
      size="icon-sm"
      type="button"
      variant="ghost"
    >
      <Icon aria-hidden="true" weight="duotone" />
    </Button>
  );

  return (
    <>
      {button("up", t("move_up", { name }), ArrowUpLineIcon, index <= 0, () => {
        move(index - 1, "up");
      })}
      {button(
        "down",
        t("move_down", { name }),
        ArrowDownIcon,
        index >= siblings.length - 1,
        () => {
          move(index + 1, "down");
        },
      )}
      {parent
        ? button(
            "out",
            t("unnest", { name, parent: nameOf(parent) }),
            TextOutdentIcon,
            unnested === null,
            () => {
              if (unnested) setHeader(unnested, "in");
            },
          )
        : button(
            "in",
            t("nest", { name, parent: above ? nameOf(above) : "" }),
            TextIndentIcon,
            nested === null,
            () => {
              if (nested) setHeader(nested, "out");
            },
          )}
    </>
  );
};

const HeaderSection = ({
  draft,
  onChange,
  tree,
}: {
  draft: NavigationDraft;
  onChange: (draft: NavigationDraft) => void;
  tree: TreeContext;
}) => {
  const t = useTranslations("admin.system.navigation.header");
  const tPicker = useTranslations("admin.system.navigation.picker");
  const tTree = useTranslations("admin.system.navigation.tree");
  const tLayout = useTranslations("admin.system.navigation.layout");
  const { language } = useGeneralLanguage();
  const layoutOf = ({ link }: HeaderTreeRow) => {
    if (!("presentation" in link) || !link.presentation) return undefined;
    if (link.presentation.type === "featured") return tLayout("featured");
    const heading = resolveSiteNavigationText(link.presentation.heading, {
      locale: language,
      defaultLocale: getVitNodeConfig().i18n.defaultLocale,
    });
    return heading ? tLayout("group_name", { heading }) : tLayout("group");
  };
  const nameOf = useRowName();
  const pathOf = ({ id }: HeaderTreeRow): Path => {
    const parent = parentOf(draft.header, id);

    return parent
      ? [
          "header",
          draft.header.indexOf(parent),
          "items",
          parent.items.findIndex(child => child.id === id),
        ]
      : ["header", draft.header.findIndex(item => item.id === id)];
  };
  const addChildren = (parentId: string, picks: AddPick[]) => {
    const rows = rowsOfPicks(picks).map(asDraftChild);
    onChange(addDraftChildren(draft, parentId, rows));
    selectAdded(rows, id => {
      tree.onSelect({ childId: id, kind: "child", parentId });
    });
  };
  const addHeaderRows = (picks: AddPick[]) => {
    const rows = rowsOfPicks(picks).map((link): DraftHeaderItem => ({
      ...link,
      isDropdown: false,
      items: [],
    }));
    onChange({ ...draft, header: [...draft.header, ...rows] });
    selectAdded(rows, id => {
      tree.onSelect({ id, kind: "header" });
    });
  };

  return (
    <Card render={<section />} size="sm">
      <SectionHead
        count={t("count", {
          count: draft.header.length,
          max: SITE_NAVIGATION_LIMITS.header,
        })}
        hasIssues={problemsWithin(tree.issues, ["header"], tree.submitted) > 0}
        icon={MonitorIcon}
        title={tTree("header")}
      />
      <CardContent className="flex flex-col gap-1 p-1">
        <ListIssues issues={issuesAt(tree.issues, ["header"])} />
        {draft.header.length === 0 ? (
          <EmptyMessage
            illustration="navigation"
            icon={<TreeStructureIcon aria-hidden weight="duotone" />}
          >
            {t("empty_desc")}
          </EmptyMessage>
        ) : (
          <SortableHeaderTree
            after={(row, next) => {
              // Under a dropdown's last link: add one more.
              if (row.depth === 0 || next?.depth === 1) return null;
              const parent = parentOf(draft.header, row.id);
              if (!parent) return null;

              return (
                <div className="flex flex-col gap-1 pt-0.5">
                  <ListIssues
                    issues={issuesAt(tree.issues, [
                      "header",
                      draft.header.indexOf(parent),
                      "items",
                    ])}
                  />
                  <AddDialog
                    capacity={childRoom(draft, parent.id)}
                    includeActions={false}
                    onAdd={picks => {
                      addChildren(parent.id, picks);
                    }}
                    title={tPicker("title_child", { name: nameOf(parent) })}
                    trigger={
                      <Button
                        className="text-muted-foreground w-fit"
                        size="sm"
                        type="button"
                        variant="ghost"
                      />
                    }
                    usedKeys={usedItemKeys(parent.items)}
                  >
                    <PlusIcon aria-hidden="true" />
                    {t("add_child", { name: nameOf(parent) })}
                  </AddDialog>
                </div>
              );
            }}
            header={draft.header}
            label={tTree("header")}
            nameOf={nameOf}
            onDrop={(activeId, overId, depth) => {
              const header = dropHeaderRow(
                draft.header,
                activeId,
                overId,
                depth,
              );
              onChange({ ...draft, header });
              // Its place in the tree may have changed: select it where it is.
              tree.onSelect(headerRefOf(header, activeId));
            }}
          >
            {(row, handle, isDragging) => (
              <TreeRow
                controls={{
                  handle,
                  moveButtons: (
                    <HeaderRowMoves
                      draft={draft}
                      onChange={onChange}
                      onSelect={tree.onSelect}
                      row={row}
                    />
                  ),
                }}
                isDragging={isDragging}
                isDropdown={"items" in row.link && row.link.items.length > 0}
                layoutLabel={layoutOf(row)}
                link={row.link}
                path={pathOf(row)}
                rowRef={headerRefOf(draft.header, row.id)}
                tree={tree}
              />
            )}
          </SortableHeaderTree>
        )}
      </CardContent>
      <CardFooter className="py-1">
        <AddDialog
          capacity={headerRoom(draft)}
          includeActions={false}
          onAdd={addHeaderRows}
          title={tPicker("title_header")}
          trigger={<Button size="sm" type="button" variant="ghost" />}
          usedKeys={usedItemKeys(draft.header)}
        >
          <PlusIcon aria-hidden="true" />
          {t("add_link")}
        </AddDialog>
      </CardFooter>
    </Card>
  );
};

const MobileSection = ({
  draft,
  onChange,
  tree,
}: {
  draft: NavigationDraft;
  onChange: (draft: NavigationDraft) => void;
  tree: TreeContext;
}) => {
  const t = useTranslations("admin.system.navigation.mobile");
  const tPicker = useTranslations("admin.system.navigation.picker");
  const tTree = useTranslations("admin.system.navigation.tree");
  const nameOf = useRowName();
  const iconOf = useRowIcon();
  const max = SITE_NAVIGATION_LIMITS.mobileBottomBar;
  const copyable = copyableHeaderLinks(draft.header);
  const add = (picks: AddPick[]) => {
    const rows = rowsOfPicks(picks, copyable);
    onChange({
      ...draft,
      mobileBottomBar: [...draft.mobileBottomBar, ...rows],
    });
    selectAdded(rows, id => {
      tree.onSelect({ id, kind: "mobile" });
    });
  };

  return (
    <Card render={<section />} size="sm">
      <SectionHead
        count={t("count", { count: draft.mobileBottomBar.length, max })}
        hasIssues={
          problemsWithin(tree.issues, ["mobileBottomBar"], tree.submitted) > 0
        }
        icon={DeviceMobileIcon}
        title={tTree("mobile")}
      />
      <CardContent className="flex flex-col gap-1 p-1">
        <ListIssues issues={issuesAt(tree.issues, ["mobileBottomBar"])} />
        {draft.mobileBottomBar.length === 0 ? (
          <EmptyMessage
            illustration="navigation"
            icon={<TreeStructureIcon aria-hidden weight="duotone" />}
          >
            {t("empty_desc")}
          </EmptyMessage>
        ) : (
          <SortableRows
            className="gap-0.5"
            items={draft.mobileBottomBar}
            label={tTree("mobile")}
            nameOf={nameOf}
            onMove={(from, to) => {
              onChange({
                ...draft,
                mobileBottomBar: moveItem(draft.mobileBottomBar, from, to),
              });
            }}
          >
            {(link, index, controls, isDragging) => (
              <TreeRow
                controls={controls}
                isDragging={isDragging}
                link={link}
                path={["mobileBottomBar", index]}
                rowRef={{ id: link.id, kind: "mobile" }}
                tree={tree}
              />
            )}
          </SortableRows>
        )}
      </CardContent>
      <CardFooter className="py-1">
        <AddDialog
          capacity={barRoom(draft)}
          copyFromHeader={copyable.map(link => ({
            id: link.id,
            name: nameOf(link),
            ...(link.item ? {} : { href: link.href }),
            ...(iconOf(link) ? { icon: iconOf(link) } : {}),
          }))}
          includeActions
          maxSlots={max}
          onAdd={add}
          title={tPicker("title_mobile")}
          trigger={<Button size="sm" type="button" variant="ghost" />}
          usedKeys={usedItemKeys(draft.mobileBottomBar)}
        >
          <PlusIcon aria-hidden="true" />
          {t("add_link")}
        </AddDialog>
      </CardFooter>
    </Card>
  );
};

/**
 * What the inspector calls the selected row: header link, dropdown, a
 * parent's link or bottom-bar shortcut.
 */
const useRowKindLabel = () => {
  const t = useTranslations("admin.system.navigation");
  const nameOf = useRowName();

  return (
    draft: NavigationDraft,
    rowRef: NavigationRowRef,
    link: DraftLink,
  ): string => {
    if (rowRef.kind === "mobile") return t("inspector.mobile");
    if (rowRef.kind === "child") {
      const parent = draft.header.find(item => item.id === rowRef.parentId);
      if (parent) return t("inspector.child", { name: nameOf(parent) });
    }
    if ("isDropdown" in link && link.isDropdown) {
      return t("inspector.dropdown");
    }

    return t("inspector.header");
  };
};

/**
 * The inspector's footer for a header or dropdown link: "Add link inside"
 * (header links only - the way to start a dropdown without dragging) and
 * "Add to bottom bar".
 */
const InspectorActions = ({
  draft,
  link,
  onChange,
  onSelect,
  rowRef,
}: {
  draft: NavigationDraft;
  link: DraftLink;
  onChange: (draft: NavigationDraft) => void;
  onSelect: (ref: NavigationRowRef) => void;
  rowRef: Exclude<NavigationRowRef, { kind: "mobile" }>;
}) => {
  const t = useTranslations("admin.system.navigation");
  const nameOf = useRowName();
  const addChildren = (picks: AddPick[]) => {
    if (rowRef.kind !== "header") return;
    const parentId = rowRef.id;
    const rows = rowsOfPicks(picks).map(asDraftChild);
    onChange(addDraftChildren(draft, parentId, rows));
    selectAdded(rows, id => {
      onSelect({ childId: id, kind: "child", parentId });
    });
  };

  return (
    <CardFooter>
      {rowRef.kind === "header" ? (
        <AddDialog
          capacity={childRoom(draft, rowRef.id)}
          includeActions={false}
          onAdd={addChildren}
          title={t("picker.title_child", { name: nameOf(link) })}
          trigger={<Button size="sm" type="button" variant="outline" />}
          usedKeys={usedItemKeys((link as DraftHeaderItem).items)}
        >
          <ListPlusIcon aria-hidden="true" />
          {t("inspector.add_child")}
        </AddDialog>
      ) : null}
      <Button
        disabled={barRoom(draft) === 0 || !hasDestination(link)}
        onClick={() => {
          onChange({
            ...draft,
            mobileBottomBar: [...draft.mobileBottomBar, shortcutOf(link)],
          });
          toast.success(t("inspector.added_toast.title"), {
            description: t("inspector.added_toast.desc"),
          });
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <DeviceMobileIcon aria-hidden="true" weight="duotone" />
        {t("inspector.add_to_bar")}
      </Button>
    </CardFooter>
  );
};

/**
 * The selected row's fields. A field's "required" problem shows once it was
 * left or a save was attempted; other problems show as soon as they happen.
 */
const Inspector = ({
  draft,
  issues,
  onChange,
  onRemove,
  onSelect,
  rowRef,
  submitted,
}: {
  draft: NavigationDraft;
  issues: readonly SiteNavigationIssue[];
  onChange: (draft: NavigationDraft) => void;
  onRemove: (ref: NavigationRowRef) => void;
  onSelect: (ref: NavigationRowRef) => void;
  rowRef: NavigationRowRef;
  submitted: boolean;
}) => {
  const t = useTranslations("admin.system.navigation");
  const nameOf = useRowName();
  const catalog = useNavItemCatalog();
  const kindOf = useRowKindLabel();
  const [touched, setTouched] = React.useState<ReadonlySet<string>>(new Set());
  const found = findDraftRow(draft, rowRef);
  if (!found) return null;
  const { link, path } = found;
  const option = link.item ? catalog.find(link.item) : undefined;
  const touch = (field: string) => {
    setTouched(current =>
      current.has(field) ? current : new Set(current).add(field),
    );
  };
  const revealed = (field: string) => submitted || touched.has(field);
  const change = (next: DraftChild | DraftLink) => {
    onChange(updateDraftRow(draft, rowRef, next));
  };
  const kind = kindOf(draft, rowRef, link);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="truncate text-base" render={<h2 />}>
          {nameOf(link)}
        </CardTitle>
        <CardDescription>{kind}</CardDescription>
        <CardAction>
          <RemoveRowButton
            name={nameOf(link)}
            onRemove={() => {
              onRemove(rowRef);
            }}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {link.item ? <ItemSource item={link.item} /> : null}
        <NavigationTextField
          description={
            option ? t("fields.label_item", { title: option.title }) : undefined
          }
          issues={issuesAt(issues, [...path, "label"])}
          kind={rowRef.kind === "mobile" ? "mobileLabel" : "headerLabel"}
          label={t("fields.label")}
          onBlur={() => {
            touch("label");
          }}
          onChange={label => {
            change({ ...link, label });
          }}
          optional={link.item !== null}
          placeholder={option?.title}
          revealed={revealed("label")}
          value={link.label}
        />
        {rowRef.kind === "child" ? (
          <NavigationTextField
            description={t("fields.description_desc")}
            issues={issuesAt(issues, [...path, "description"])}
            kind="description"
            label={t("fields.description")}
            onBlur={() => {
              touch("description");
            }}
            onChange={description => {
              change({ ...link, description });
            }}
            optional
            placeholder={option?.description}
            revealed={revealed("description")}
            value={(link as DraftChild).description}
          />
        ) : null}
        {"description" in link ? (
          <NavigationPresentationField
            issues={issues}
            link={link}
            onBlur={() => {
              touch("heading");
            }}
            onChange={presentation => {
              change({ ...link, presentation });
            }}
            path={[...path, "presentation"]}
            revealed={revealed("heading")}
          />
        ) : null}
        {link.item ? null : (
          <NavigationHrefField
            issues={issuesAt(issues, [...path, "href"])}
            onBlur={() => {
              touch("href");
            }}
            onChange={href => {
              change({ ...link, href });
            }}
            revealed={revealed("href")}
            value={link.href}
          />
        )}
        <NavigationIconField
          description={link.item ? t("fields.icon_item_desc") : undefined}
          issues={issuesAt(issues, [...path, "icon"])}
          onChange={icon => {
            change({ ...link, icon });
          }}
          placeholder={link.item ? t("fields.icon_item") : undefined}
          value={link.icon}
        />
        {link.item ? null : (
          <NavigationNewTabField
            onChange={isOpenInNewTab => {
              change({ ...link, isOpenInNewTab });
            }}
            value={link.isOpenInNewTab}
          />
        )}
      </CardContent>
      {rowRef.kind === "mobile" ? null : (
        <InspectorActions
          draft={draft}
          link={link}
          onChange={onChange}
          onSelect={onSelect}
          rowRef={rowRef}
        />
      )}
    </Card>
  );
};

/** The row after `ref` in its list, else the one before, else `null`. */
const neighbourOf = (
  draft: NavigationDraft,
  ref: NavigationRowRef,
): NavigationRowRef | null => {
  const pick = <T extends { id: string }>(items: readonly T[], id: string) => {
    const index = items.findIndex(item => item.id === id);

    return items[index + 1] ?? items[index - 1];
  };
  if (ref.kind === "mobile") {
    const next = pick(draft.mobileBottomBar, ref.id);

    return next ? { id: next.id, kind: "mobile" } : null;
  }
  if (ref.kind === "header") {
    const next = pick(draft.header, ref.id);

    return next ? { id: next.id, kind: "header" } : null;
  }
  const parent = draft.header.find(item => item.id === ref.parentId);
  const next = parent ? pick(parent.items, ref.childId) : undefined;

  return next
    ? { childId: next.id, kind: "child", parentId: ref.parentId }
    : { id: ref.parentId, kind: "header" };
};

/**
 * The menu editor: a tree of the header (dropdown links nested under their
 * dropdown) and the phone bar, each row draggable, beside an inspector with
 * the selected row's fields. Edits `draft` through `onChange` only; the
 * selection and the hovered row are the screen's state, reported through
 * `onSelect` and `onHover` so the preview can light that link.
 */
export const NavigationEditor = ({
  draft,
  issues,
  onChange,
  onHover,
  onSelect,
  selected,
  submitted,
}: {
  draft: NavigationDraft;
  issues: readonly SiteNavigationIssue[];
  onChange: (draft: NavigationDraft) => void;
  onHover: (id: null | string) => void;
  onSelect: (ref: NavigationRowRef | null) => void;
  selected: NavigationRowRef | null;
  submitted: boolean;
}) => {
  const t = useTranslations("admin.system.navigation");
  const remove = (ref: NavigationRowRef) => {
    const next = neighbourOf(draft, ref);
    onChange(removeDraftRow(draft, ref));
    onSelect(next);
    if (next) focusRow(rowIdOf(next));
  };
  // Under the tree on narrow screens, so a picked link brings its form into view.
  const select = (ref: NavigationRowRef) => {
    onSelect(ref);
    revealWhenRendered("[data-navigation-inspector]");
  };
  const tree: TreeContext = {
    issues,
    onHover,
    onRemove: remove,
    onSelect: select,
    selected,
    submitted,
  };
  const isSelectedFound =
    selected !== null && findDraftRow(draft, selected) !== null;

  return (
    <div className="grid items-start gap-4 @3xl/navigation:grid-cols-[22rem_minmax(0,1fr)]">
      <nav aria-label={t("tree.label")} className="flex min-w-0 flex-col gap-4">
        <HeaderSection draft={draft} onChange={onChange} tree={tree} />
        <MobileSection draft={draft} onChange={onChange} tree={tree} />
      </nav>

      <section
        className="min-w-0 scroll-mt-4 @3xl/navigation:sticky @3xl/navigation:top-4"
        data-navigation-inspector
      >
        {selected && isSelectedFound ? (
          <Inspector
            draft={draft}
            issues={issues}
            key={rowIdOf(selected)}
            onChange={onChange}
            onRemove={remove}
            onSelect={select}
            rowRef={selected}
            submitted={submitted}
          />
        ) : (
          <Card variant="secondary">
            <CardContent>
              <EmptyMessage
                illustration="navigation"
                icon={<CursorClickIcon aria-hidden weight="duotone" />}
                description={t("inspector.empty_desc")}
                size="default"
              >
                {t("inspector.empty_title")}
              </EmptyMessage>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
};
