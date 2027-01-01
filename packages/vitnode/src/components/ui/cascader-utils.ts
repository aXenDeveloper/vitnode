import type React from "react";

/**
 * One option in a {@link Cascader}-style tree. An option with `children` is a
 * branch that opens the next level; only leaves can be chosen, unless the
 * cascader has `selectableBranches`.
 */
export interface CascaderOption {
  children?: CascaderOption[];
  /**
   * A CSS color for the option, such as a category's color: its row is tinted
   * with it on hover, focus and while open.
   */
  color?: null | string;
  /** A second, muted line under the label in the list. */
  description?: null | string;
  disabled?: boolean;
  /** Shown before the label in the list and on the trigger. */
  icon?: React.ReactNode;
  label: string;
  value: string;
}

/** An option's color as the soft `--cascader-tint` behind its row or chip. */
export const cascaderTintStyle = (color: null | string | undefined) =>
  color
    ? ({
        "--cascader-tint": `color-mix(in oklch, ${color} 14%, transparent)`,
      } as React.CSSProperties)
    : undefined;

export type CascaderLevel = number | string;

export const isCascaderBranch = (option: CascaderOption) =>
  !!option.children?.length;

export const findCascaderPath = (
  options: readonly CascaderOption[],
  value: string,
): CascaderOption[] => {
  for (const option of options) {
    if (option.value === value) return [option];

    if (option.children) {
      const rest = findCascaderPath(option.children, value);
      if (rest.length) return [option, ...rest];
    }
  }

  return [];
};

/** A branch is `"mixed"` while only some of what it holds is selected. */
export type CascaderCheck = "mixed" | boolean;

/**
 * The values that can be selected at `option` and below it: its leaves, and
 * with `includeBranches` the branches too. Nothing below a disabled option.
 */
export const cascaderChoices = (
  option: CascaderOption,
  includeBranches: boolean,
): string[] => {
  if (option.disabled) return [];
  if (!option.children?.length) return [option.value];

  return [
    ...(includeBranches ? [option.value] : []),
    ...option.children.flatMap(child =>
      cascaderChoices(child, includeBranches),
    ),
  ];
};

export const cascaderCheck = (
  choices: readonly string[],
  selected: ReadonlySet<string>,
): CascaderCheck => {
  const count = choices.filter(value => selected.has(value)).length;
  if (count === 0) return false;

  return count === choices.length ? true : "mixed";
};

/** The selected options, with one branch in place of everything it holds. */
export const cascaderSelection = (
  options: readonly CascaderOption[],
  selected: ReadonlySet<string>,
): CascaderOption[] =>
  options.flatMap(option => {
    const check = cascaderCheck(cascaderChoices(option, true), selected);
    if (check !== "mixed") return check ? [option] : [];

    return [
      ...(selected.has(option.value) ? [option] : []),
      ...cascaderSelection(option.children ?? [], selected),
    ];
  });

/** Selects all of `choices`, or none of them once all are selected. */
export const toggleCascaderChoices = (
  values: readonly string[],
  choices: readonly string[],
): string[] => {
  const selected = new Set(values);
  if (cascaderCheck(choices, selected) !== true) {
    return [...new Set([...values, ...choices])];
  }
  const removed = new Set(choices);

  return values.filter(value => !removed.has(value));
};

const normalizeLabel = (label: string) =>
  label
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export const searchCascader = (
  options: readonly CascaderOption[],
  query: string,
  limit = 50,
  includeBranches = false,
): CascaderOption[][] => {
  const needle = normalizeLabel(query.trim());
  if (!needle) return [];

  const results: CascaderOption[][] = [];
  const walk = (
    list: readonly CascaderOption[],
    trail: readonly CascaderOption[],
  ) => {
    for (const option of list) {
      if (results.length >= limit) return;
      const path = [...trail, option];

      if (option.children?.length) {
        // A branch that can be chosen is a result of its own when its label
        // matches; its children still search on.
        if (
          includeBranches &&
          !option.disabled &&
          normalizeLabel(option.label).includes(needle)
        ) {
          results.push(path);
        }
        walk(option.children, path);
      } else if (
        path.some(node => normalizeLabel(node.label).includes(needle))
      ) {
        results.push(path);
      }
    }
  };
  walk(options, []);

  return results;
};

export const cascaderColumns = (
  options: CascaderOption[],
  activePath: readonly string[],
): CascaderOption[][] => {
  const columns = [options];
  let level = options;

  for (const value of activePath) {
    const node = level.find(option => option.value === value);
    if (!node?.children?.length) break;

    columns.push(node.children);
    level = node.children;
  }

  return columns;
};

export const isRtl = (element: Element) =>
  getComputedStyle(element).direction === "rtl";

export const panelOf = (element: Element) =>
  element.closest("[data-slot=cascader-panel]");

const enabledOptions = (panel: Element | null, level: CascaderLevel) =>
  [
    ...(panel?.querySelectorAll<HTMLButtonElement>(
      `[data-cascader-level="${level}"]:not([disabled])`,
    ) ?? []),
  ].filter(option => !option.closest("[inert]"));

export const focusOption = (
  panel: Element | null,
  level: CascaderLevel,
  pick: "active" | "first" | "last",
) => {
  const options = enabledOptions(panel, level);
  const target =
    pick === "first"
      ? options[0]
      : pick === "last"
        ? options.at(-1)
        : (options.find(option => option.dataset.active === "true") ??
          options[0]);

  target?.focus();
};

interface CascaderKeyboardContext {
  goBack: (panel: Element | null) => void;
  isDrill: boolean;
  level: CascaderLevel;
  openBranch: (
    level: number,
    option: CascaderOption,
    panel: Element | null,
    focusNext: boolean,
  ) => void;
  option: CascaderOption;
  searchable: boolean;
  /** Set where Space selects, so Enter is free to open a branch. */
  toggle?: () => void;
}

const moveWithinLevel = (
  event: React.KeyboardEvent<HTMLButtonElement>,
  panel: Element | null,
  { level, searchable }: CascaderKeyboardContext,
) => {
  const siblings = enabledOptions(panel, level);
  const position = siblings.indexOf(event.currentTarget);

  switch (event.key) {
    case "ArrowDown":
      siblings[Math.min(siblings.length - 1, position + 1)]?.focus();
      break;
    case "ArrowUp":
      if (position <= 0 && searchable) {
        panel
          ?.querySelector<HTMLInputElement>("[data-cascader-search]")
          ?.focus();
      } else {
        siblings[Math.max(0, position - 1)]?.focus();
      }
      break;
    case "End":
      focusOption(panel, level, "last");
      break;
    case "Home":
      focusOption(panel, level, "first");
      break;
    default:
      return false;
  }

  event.preventDefault();

  return true;
};

const moveAcrossLevels = (
  event: React.KeyboardEvent<HTMLButtonElement>,
  panel: Element | null,
  { goBack, isDrill, level, openBranch, option }: CascaderKeyboardContext,
) => {
  if (typeof level !== "number") return;

  const rtl = isRtl(event.currentTarget);
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";

  if (event.key === forward && isCascaderBranch(option)) {
    event.preventDefault();
    openBranch(level, option, panel, true);
  } else if (event.key === backward && level > 0) {
    event.preventDefault();
    if (isDrill) {
      goBack(panel);
    } else {
      focusOption(panel, level - 1, "active");
    }
  }
};

export const handleCascaderOptionKeyDown = (
  event: React.KeyboardEvent<HTMLButtonElement>,
  context: CascaderKeyboardContext,
) => {
  const panel = panelOf(event.currentTarget);

  if (event.key === " " && context.toggle) {
    event.preventDefault();
    context.toggle();

    return;
  }
  if (!moveWithinLevel(event, panel, context)) {
    moveAcrossLevels(event, panel, context);
  }
};
