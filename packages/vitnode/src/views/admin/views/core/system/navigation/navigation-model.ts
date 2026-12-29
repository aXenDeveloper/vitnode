import type {
  SiteNavigationDocument,
  SiteNavigationIssue,
  SiteNavigationPresentation,
  SiteNavigationItemRef,
} from "@vitnode/api/lib/site-navigation";

import {
  isSiteNavigationIconId,
  normalizeSiteNavigationDocument,
  SITE_NAVIGATION_LIMITS,
  siteNavigationIssues,
} from "@vitnode/api/lib/site-navigation";

import type {
  NavigationConfig,
  NavigationIcon,
  NavigationItemConfig,
  NavigationLinkConfig,
} from "@/lib/navigation";

import { isNavigationItemConfig } from "@/lib/navigation";
import { navigationIconIdOf } from "@/lib/navigation-icons";

/** A label or description being edited: one value per language. */
export type DraftText = { languageCode: string; value: string }[];

/**
 * One row of the editor: a link of its own, or a plugin's item (`item`),
 * whose label and icon are optional overrides and whose `href` stays `""`.
 */
export interface DraftLink {
  href: string;
  /** A catalog icon id, or `null` for none (a plugin item's own icon). */
  icon: null | string;
  id: string;
  isOpenInNewTab: boolean;
  /** The plugin item the row shows, or `null` for a link of its own. */
  item: null | SiteNavigationItemRef;
  label: DraftText;
}

/** A dropdown link, with the description the dropdown shows. */
export interface DraftChild extends DraftLink {
  description: DraftText;
  presentation?: SiteNavigationPresentation;
}

/** A header row; a dropdown when `isDropdown` (one level only). */
export interface DraftHeaderItem extends DraftLink {
  isDropdown: boolean;
  items: DraftChild[];
}

/**
 * The whole editor state: both menus as the screen shows them, and whether
 * saving publishes them (`override`) or keeps the configured menus
 * (`inherit`). While inheriting, `header` and `mobileBottomBar` hold the copy
 * of the configured menus (see {@link draftOfConfig}), so they can be edited
 * straight away; the first edit switches to `override`. Selection, hover and
 * the preview language never touch it.
 */
export interface NavigationDraft {
  header: DraftHeaderItem[];
  mobileBottomBar: DraftLink[];
  mode: "inherit" | "override";
}

export const INHERIT_DRAFT: NavigationDraft = {
  header: [],
  mobileBottomBar: [],
  mode: "inherit",
};

/** A new row id: random, URL-safe, unique enough for one document. */
const newRowId = (): string => {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);

  return [...bytes]
    .map(byte => byte.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 12);
};

const copyText = (
  text: undefined | { languageCode: string; value: string }[],
) => (text ?? []).map(item => ({ ...item }));

const copyItem = (
  item: null | SiteNavigationItemRef | undefined,
): null | SiteNavigationItemRef =>
  item ? { itemId: item.itemId, pluginId: item.pluginId } : null;

type SavedLink = Omit<Partial<DraftLink>, "label"> &
  Pick<DraftLink, "href" | "id"> & { label?: DraftText };

const draftLinkOf = (link: SavedLink): DraftLink => ({
  href: link.href,
  icon: link.icon ?? null,
  id: link.id,
  isOpenInNewTab: link.isOpenInNewTab ?? false,
  item: copyItem(link.item),
  label: copyText(link.label),
});

/** The editor state of a saved document, or inherit for `null`. */
export const draftOfDocument = (
  document: null | SiteNavigationDocument,
): NavigationDraft => {
  if (document === null) return INHERIT_DRAFT;

  return {
    header: document.header.map(item => ({
      ...draftLinkOf(item),
      isDropdown: Boolean(item.items?.length),
      items: (item.items ?? []).map(child => ({
        ...draftLinkOf(child),
        description: copyText(child.description),
        ...(child.presentation ? { presentation: child.presentation } : {}),
      })),
    })),
    mobileBottomBar: document.mobileBottomBar.map(draftLinkOf),
    mode: "override",
  };
};

/** The document a draft publishes (normalized), or `null` to inherit. */
export const documentOfDraft = (
  draft: NavigationDraft,
): null | SiteNavigationDocument =>
  draft.mode === "inherit"
    ? null
    : normalizeSiteNavigationDocument({
        header: draft.header.map(({ isDropdown: _, items, ...item }) => ({
          ...item,
          items,
        })),
        mobileBottomBar: draft.mobileBottomBar,
      });

/** Every problem of the draft; none while it inherits. */
export const draftIssues = (
  draft: NavigationDraft,
  defaultLocale: string,
): SiteNavigationIssue[] => {
  const document = documentOfDraft(draft);

  return document ? siteNavigationIssues(document, { defaultLocale }) : [];
};

/** The issues located at exactly `path` (one field of one row). */
export const issuesAt = (
  issues: readonly SiteNavigationIssue[],
  path: readonly (number | string)[],
): SiteNavigationIssue[] =>
  issues.filter(
    issue =>
      issue.path.length === path.length &&
      issue.path.every((part, index) => part === path[index]),
  );

/** Where a row lives: a header row, a dropdown link, or a bar shortcut. */
export type NavigationRowRef =
  | { childId: string; kind: "child"; parentId: string }
  | { id: string; kind: "header" }
  | { id: string; kind: "mobile" };

/** The id of the row a reference points at. */
export const rowIdOf = (ref: NavigationRowRef): string =>
  ref.kind === "child" ? ref.childId : ref.id;

/** The row `ref` points at and its issue path, or `null` once it is gone. */
export const findDraftRow = (
  draft: NavigationDraft,
  ref: NavigationRowRef,
): null | {
  link: DraftChild | DraftHeaderItem | DraftLink;
  path: (number | string)[];
} => {
  if (ref.kind === "mobile") {
    const index = draft.mobileBottomBar.findIndex(link => link.id === ref.id);

    return index < 0
      ? null
      : {
          link: draft.mobileBottomBar[index],
          path: ["mobileBottomBar", index],
        };
  }
  const parentId = ref.kind === "child" ? ref.parentId : ref.id;
  const index = draft.header.findIndex(item => item.id === parentId);
  const item = draft.header[index];
  if (!item) return null;
  if (ref.kind === "header") return { link: item, path: ["header", index] };
  const childIndex = item.items.findIndex(child => child.id === ref.childId);

  return childIndex < 0
    ? null
    : {
        link: item.items[childIndex],
        path: ["header", index, "items", childIndex],
      };
};

/** The draft with the row `ref` replaced by `next` (its other fields kept). */
export const updateDraftRow = (
  draft: NavigationDraft,
  ref: NavigationRowRef,
  next: DraftChild | DraftLink,
): NavigationDraft => {
  if (ref.kind === "mobile") {
    return {
      ...draft,
      mobileBottomBar: draft.mobileBottomBar.map(link =>
        link.id === ref.id ? next : link,
      ),
    };
  }
  if (ref.kind === "header") {
    return {
      ...draft,
      header: draft.header.map(item =>
        item.id === ref.id ? { ...item, ...next } : item,
      ),
    };
  }

  return {
    ...draft,
    header: draft.header.map(item =>
      item.id === ref.parentId
        ? {
            ...item,
            items: item.items.map(child =>
              child.id === ref.childId ? { ...child, ...next } : child,
            ),
          }
        : item,
    ),
  };
};

/** The draft without the row `ref` (a header row leaves with its dropdown links). */
export const removeDraftRow = (
  draft: NavigationDraft,
  ref: NavigationRowRef,
): NavigationDraft => {
  if (ref.kind === "mobile") {
    return {
      ...draft,
      mobileBottomBar: draft.mobileBottomBar.filter(link => link.id !== ref.id),
    };
  }
  if (ref.kind === "header") {
    return {
      ...draft,
      header: draft.header.filter(item => item.id !== ref.id),
    };
  }

  return {
    ...draft,
    header: draft.header.map(item =>
      item.id === ref.parentId
        ? { ...item, items: item.items.filter(c => c.id !== ref.childId) }
        : item,
    ),
  };
};

/** One header row in tree order: a header link (depth 0) or a dropdown link (depth 1). */
export interface HeaderTreeRow {
  depth: 0 | 1;
  id: string;
  link: DraftChild | DraftHeaderItem;
}

const linkOnly = ({
  href,
  icon,
  id,
  isOpenInNewTab,
  item,
  label,
}: DraftLink): DraftLink => ({ href, icon, id, isOpenInNewTab, item, label });

const asHeaderItem = (link: DraftLink): DraftHeaderItem => ({
  ...linkOnly(link),
  isDropdown: false,
  items: [],
});

const asChild = (link: DraftChild | DraftHeaderItem): DraftChild => ({
  ...linkOnly(link),
  description: "description" in link ? link.description : [],
  ...("presentation" in link ? { presentation: link.presentation } : {}),
});

/** The header as rows in tree order, each dropdown followed by its links. */
export const headerTreeRows = (
  header: readonly DraftHeaderItem[],
): HeaderTreeRow[] =>
  header.flatMap(item => [
    { depth: 0 as const, id: item.id, link: item },
    ...item.items.map(child => ({
      depth: 1 as const,
      id: child.id,
      link: child,
    })),
  ]);

/**
 * The header of rows in tree order: a depth-1 row goes into the dropdown of
 * the nearest header link above it (a first row has none, so it stays a
 * header link). A header link is a dropdown exactly when it holds links; a
 * link moved out of a dropdown drops its description, which only dropdowns
 * show.
 */
export const headerOfTreeRows = (
  rows: readonly HeaderTreeRow[],
): DraftHeaderItem[] => {
  const header: DraftHeaderItem[] = [];
  for (const row of rows) {
    const parent = header.at(-1);
    if (row.depth === 1 && parent) parent.items.push(asChild(row.link));
    else header.push(asHeaderItem(row.link));
  }

  return header.map(item => ({ ...item, isDropdown: item.items.length > 0 }));
};

/**
 * The depth a dragged row lands at when dropped over `overId`, `dragDepth`
 * levels to the right (negative: left) of where it started. Only rows
 * without links of their own may nest, and only below another row; a row
 * dropped between two dropdown links without a sideways drag joins them.
 * `rows` are the rows shown while dragging: the dragged dropdown's own links
 * left out.
 */
export const headerDropDepth = (
  rows: readonly HeaderTreeRow[],
  activeId: string,
  overId: string,
  dragDepth: number,
  { canNest }: { canNest: boolean },
): 0 | 1 => {
  const from = rows.findIndex(row => row.id === activeId);
  const to = rows.findIndex(row => row.id === overId);
  const active = rows[from];
  if (!active || to < 0) return active?.depth ?? 0;
  const moved = moveItem(rows, from, to);
  const previous = moved[to - 1];
  const next = moved[to + 1];
  const maxDepth = canNest && previous ? 1 : 0;
  const stays = dragDepth === 0 && canNest && next?.depth === 1 ? 1 : 0;
  const depth = Math.max(stays, Math.min(maxDepth, active.depth + dragDepth));

  return depth === 1 ? 1 : 0;
};

/**
 * The header after the row `activeId` was dropped over `overId` at `depth`.
 * A dropdown moves with its links; a header link dropped among a dropdown's
 * links lands right after that dropdown, which keeps all of them.
 */
export const dropHeaderRow = (
  header: readonly DraftHeaderItem[],
  activeId: string,
  overId: string,
  depth: 0 | 1,
): DraftHeaderItem[] => {
  const all = headerTreeRows(header);
  const start = all.findIndex(row => row.id === activeId);
  let end = start + 1;
  if (all[start]?.depth === 0) {
    while (all[end]?.depth === 1) end += 1;
  }
  const carried = all.slice(start + 1, end);
  const carriedIds = new Set(carried.map(row => row.id));
  const rows = all.filter(row => !carriedIds.has(row.id));
  const from = rows.findIndex(row => row.id === activeId);
  const to = rows.findIndex(row => row.id === overId);
  if (from < 0 || to < 0) return [...header];
  const moved = moveItem(rows, from, to).map(row =>
    row.id === activeId ? { ...row, depth } : row,
  );
  let at = moved.findIndex(row => row.id === activeId);
  const landed = moved[at];
  if (landed && depth === 0 && moved[at + 1]?.depth === 1) {
    moved.splice(at, 1);
    while (moved[at]?.depth === 1) at += 1;
    moved.splice(at, 0, landed);
  }
  moved.splice(at + 1, 0, ...carried);

  return headerOfTreeRows(moved);
};

/**
 * The header link `id` moved into the dropdown of the header link above it,
 * as its last link. `null` when it cannot: the first row, a dropdown link
 * already, or a dropdown with links of its own.
 */
export const nestHeaderRow = (
  header: readonly DraftHeaderItem[],
  id: string,
): DraftHeaderItem[] | null => {
  const index = header.findIndex(item => item.id === id);
  const item = header[index];
  if (index < 1 || !item || item.items.length > 0) return null;
  const rows = headerTreeRows(header).map(row =>
    row.id === id ? { ...row, depth: 1 as const } : row,
  );

  return headerOfTreeRows(rows);
};

/**
 * The dropdown link `id` moved out of its dropdown, to the header right after
 * it. `null` when it is a header link already.
 */
export const unnestHeaderRow = (
  header: readonly DraftHeaderItem[],
  id: string,
): DraftHeaderItem[] | null => {
  const parentIndex = header.findIndex(item =>
    item.items.some(child => child.id === id),
  );
  const parent = header[parentIndex];
  const child = parent?.items.find(candidate => candidate.id === id);
  if (!parent || !child) return null;
  const items = parent.items.filter(candidate => candidate.id !== id);
  const next = [...header];
  next.splice(
    parentIndex,
    1,
    { ...parent, isDropdown: items.length > 0, items },
    asHeaderItem(child),
  );

  return next;
};

/** Moves the item at `from` to `to` (clamped), keeping everything else. */
export const moveItem = <T>(items: readonly T[], from: number, to: number) => {
  const target = Math.max(0, Math.min(items.length - 1, to));
  if (from === target || from < 0 || from >= items.length) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);

  return next;
};

const newDraftLink = (): DraftLink => ({
  href: "",
  icon: null,
  id: newRowId(),
  isOpenInNewTab: false,
  item: null,
  label: [],
});

/**
 * A row showing a plugin's item: no label, link or icon of its own, so it
 * follows the plugin's until the administrator overrides them.
 */
export const newDraftItemRow = (item: SiteNavigationItemRef): DraftLink => ({
  ...newDraftLink(),
  item: copyItem(item),
});

export const newDraftHeaderItem = (isDropdown: boolean): DraftHeaderItem => ({
  ...newDraftLink(),
  isDropdown,
  items: [],
});

/** A dropdown link made from any row: a custom link or a plugin's item. */
export const asDraftChild = (link: DraftLink): DraftChild => ({
  ...link,
  description: [],
});

/** The draft with `children` added as the last links of the dropdown `parentId`. */
export const addDraftChildren = (
  draft: NavigationDraft,
  parentId: string,
  children: readonly DraftChild[],
): NavigationDraft => ({
  ...draft,
  header: draft.header.map(item =>
    item.id === parentId
      ? { ...item, isDropdown: true, items: [...item.items, ...children] }
      : item,
  ),
});

/** One choice of the add dialog. */
export type AddPick =
  | { id: string; type: "copy" }
  | { ref: SiteNavigationItemRef; type: "item" }
  | { type: "custom" };

/**
 * The rows picks become, in order: an empty custom link, a plugin's item, or
 * an independent copy of one of `copyable` (a copy of a row that is gone is
 * skipped).
 */
export const rowsOfPicks = (
  picks: readonly AddPick[],
  copyable: readonly DraftLink[] = [],
): DraftLink[] =>
  picks.flatMap(pick => {
    if (pick.type === "custom") return [newDraftLink()];
    if (pick.type === "item") return [newDraftItemRow(pick.ref)];
    const link = copyable.find(candidate => candidate.id === pick.id);

    return link ? [shortcutOf(link)] : [];
  });

const headerLinkCount = (draft: NavigationDraft) =>
  draft.header.reduce((total, item) => total + 1 + item.items.length, 0);

/** How many more header rows fit (header rows, and header links in all). */
export const headerRoom = (draft: NavigationDraft): number =>
  Math.max(
    0,
    Math.min(
      SITE_NAVIGATION_LIMITS.header - draft.header.length,
      SITE_NAVIGATION_LIMITS.total - headerLinkCount(draft),
    ),
  );

/** How many more links fit in the dropdown `parentId`. */
export const childRoom = (draft: NavigationDraft, parentId: string): number => {
  const parent = draft.header.find(item => item.id === parentId);

  return Math.max(
    0,
    Math.min(
      SITE_NAVIGATION_LIMITS.children - (parent?.items.length ?? 0),
      SITE_NAVIGATION_LIMITS.total - headerLinkCount(draft),
    ),
  );
};

/** How many more shortcuts fit in the bottom bar. */
export const barRoom = (draft: NavigationDraft): number =>
  Math.max(
    0,
    SITE_NAVIGATION_LIMITS.mobileBottomBar - draft.mobileBottomBar.length,
  );

/**
 * A bottom-bar shortcut copied from a header row: an independent shortcut
 * with its own id, label, link and icon - later edits of either one do not
 * reach the other.
 */
export const shortcutOf = (link: DraftLink): DraftLink => ({
  ...draftLinkOf(link),
  id: newRowId(),
});

/** Whether a row goes somewhere: an href of its own, or a plugin item. */
export const hasDestination = (link: DraftLink): boolean =>
  link.item !== null || link.href.trim() !== "";

/** Header rows a shortcut can be copied from: every link and dropdown link that goes somewhere. */
export const copyableHeaderLinks = (
  header: readonly DraftHeaderItem[],
): DraftLink[] =>
  header.flatMap(item => [item, ...item.items]).filter(hasDestination);

/**
 * A path typed with a language prefix (`/pl/forum`) as stored (`/forum`):
 * the site adds the visitor's language itself. `null` when there is none.
 */
export const pathWithoutLocalePrefix = (
  href: string,
  locales: readonly string[],
): null | string => {
  const match = /^\/([^/?#]+)(?=[/?#]|$)(.*)$/.exec(href.trim());
  if (!match || !locales.includes(match[1] ?? "")) return null;
  const rest = match[2] ?? "";

  return rest === "" || rest.startsWith("?") || rest.startsWith("#")
    ? `/${rest}`
    : rest;
};

/** A translator of one language: the message of a key, or `undefined`. */
export type ConfigMessageLookup = (key: string) => string | undefined;

/** A configured row that cannot be copied exactly. */
export interface ConfigCopyNote {
  /** The row's label in the default language. */
  label: string;
  reason: "custom_icon";
}

const textOfKey = (
  key: string | undefined,
  lookups: Readonly<Record<string, ConfigMessageLookup>>,
): DraftText =>
  key === undefined
    ? []
    : Object.entries(lookups).flatMap(([languageCode, lookup]) => {
        const value = lookup(key);

        return value ? [{ languageCode, value }] : [];
      });

const iconOf = (
  icon: NavigationIcon | undefined,
  label: string,
  notes: ConfigCopyNote[],
): null | string => {
  if (!icon) return null;
  const id = navigationIconIdOf(icon);
  if (id && isSiteNavigationIconId(id)) return id;
  notes.push({ label, reason: "custom_icon" });

  return null;
};

/**
 * The configured menus as an editable draft: message keys become the text
 * of every language the `lookups` cover, catalog icons keep their id, and a
 * custom icon is dropped and reported in `notes`, so the administrator can
 * pick a replacement before publishing. Rows keep their order and get ids
 * from their position (`config-0`, `config-0-1`, `config-bar-0`), so the same
 * config always gives the same draft - on the server and in the browser.
 * The configured menus themselves are not touched.
 */
export const draftOfConfig = (
  config: NavigationConfig | undefined,
  lookups: Readonly<Record<string, ConfigMessageLookup>>,
  defaultLocale: string,
): { draft: NavigationDraft; notes: ConfigCopyNote[] } => {
  const notes: ConfigCopyNote[] = [];
  const labelOf = (link: NavigationLinkConfig) =>
    lookups[defaultLocale]?.(link.title) ?? link.title;
  const link = (
    config: NavigationItemConfig | NavigationLinkConfig,
    id: string,
  ): DraftLink =>
    isNavigationItemConfig(config)
      ? { ...newDraftItemRow(config.item), id }
      : {
          href: config.href,
          icon: iconOf(config.icon, labelOf(config), notes),
          id,
          isOpenInNewTab: config.isOpenInNewTab ?? false,
          item: null,
          label: textOfKey(config.title, lookups),
        };

  return {
    draft: {
      header: (config?.header ?? []).map((item, index) => {
        const children = isNavigationItemConfig(item) ? [] : (item.items ?? []);

        return {
          ...link(item, `config-${index}`),
          isDropdown: children.length > 0,
          items: children.map((child, childIndex) => ({
            ...link(child, `config-${index}-${childIndex}`),
            ...(!isNavigationItemConfig(child) && child.presentation
              ? {
                  presentation:
                    child.presentation.type === "group"
                      ? {
                          type: "group" as const,
                          heading: textOfKey(
                            child.presentation.heading,
                            lookups,
                          ),
                        }
                      : child.presentation,
                }
              : {}),
            description: isNavigationItemConfig(child)
              ? []
              : textOfKey(child.description, lookups),
          })),
        };
      }),
      mobileBottomBar: (config?.mobileBottomBar ?? []).map((item, index) =>
        link(item, `config-bar-${index}`),
      ),
      mode: "override",
    },
    notes,
  };
};
