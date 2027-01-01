import {
  CaretLeftIcon,
  CaretRightIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useIsMobile } from "@/hooks/use-mobile";

import { AutoHeight } from "./auto-height";
import {
  cascaderCheck,
  cascaderChoices,
  cascaderColumns,
  type CascaderLevel,
  type CascaderOption,
  cascaderTintStyle,
  findCascaderPath,
  focusOption,
  handleCascaderOptionKeyDown,
  isCascaderBranch,
  isRtl,
  panelOf,
  searchCascader,
  toggleCascaderChoices,
} from "./cascader-utils";
import { CheckboxVisual } from "./checkbox";
import { Input } from "./input";
import { menuRowClassName, menuSeparatorClassName } from "./menu-styles";
import { PickerClear, PickerTrigger } from "./picker-trigger";
import { Popover, PopoverContent } from "./popover";

export type { CascaderOption } from "./cascader-utils";

const PANEL_TRANSITION = { duration: 0.16, ease: [0.22, 1, 0.36, 1] } as const;

const DRILL_VARIANTS = {
  center: { opacity: 1, x: 0 },
  enter: (offset: number) => ({ opacity: 0, x: offset * 12 }),
  exit: (offset: number) => ({
    opacity: 0,
    x: offset * -8,
    transition: { duration: offset ? 0.07 : 0 },
  }),
};

const PresentColumn = (props: React.ComponentProps<typeof m.div>) => {
  const isPresent = useIsPresent();

  return <m.div inert={!isPresent} {...props} />;
};

interface CascaderBaseProps {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-labelledby"?: string;
  className?: string;
  disabled?: boolean;
  /**
   * Opens a branch on `"click"` (default) or `"hover"`; hover only applies to
   * the columns layout.
   */
  expandTrigger?: "click" | "hover";
  id?: string;
  /**
   * `"drill"` (default) shows one level at a time; `"columns"` shows every
   * level side by side. Phones always use drill.
   */
  layout?: "columns" | "drill";
  /** The option tree. */
  options: CascaderOption[];
  /** Shown on the trigger while nothing is selected. */
  placeholder?: string;
  /**
   * Adds a search box that matches option labels across every level, ignoring
   * accents. Defaults to `false`.
   */
  searchable?: boolean;
  /**
   * Lets an option with children be chosen too, not only leaves, and search
   * finds it. An open branch then starts with a row that chooses it; with
   * `multiple` its own checkbox does. Defaults to `false`.
   */
  selectableBranches?: boolean;
  /**
   * Joins the labels of the selected path on the trigger. Defaults to `" / "`.
   */
  separator?: string;
  /** Shows a button that clears the selection. Defaults to `false`. */
  showClear?: boolean;
}

interface CascaderSingleProps extends CascaderBaseProps {
  /**
   * With `selectableBranches`, the label of the row that chooses an open
   * branch itself, e.g. `option => \`Post in ${option.label}\``. Defaults to
   * "Choose {label}".
   */
  branchLabel?: (option: CascaderOption) => React.ReactNode;
  /** The selected leaf's `value` when uncontrolled. Defaults to `null`. */
  defaultValue?: null | string;
  /**
   * How the trigger shows the choice: `"inline"` (default) joins the path
   * with `separator`; `"stacked"` puts the ancestors in a small line above the
   * chosen option's label and icon.
   */
  display?: "inline" | "stacked";
  multiple?: false;
  /**
   * Called with the chosen leaf's `value` (or `null` when cleared) and the path
   * of options leading to it.
   */
  onValueChange?: (value: null | string, path: CascaderOption[]) => void;
  /** The selected leaf's `value` when controlled; `null` for none. */
  value?: null | string;
}

interface CascaderMultipleProps extends CascaderBaseProps {
  /** The selected values when uncontrolled. Defaults to none. */
  defaultValue?: readonly string[];
  /**
   * With `selectableBranches`, a branch's checkbox selects everything below it
   * too, for filters where a branch stands for all it holds. Defaults to
   * `false`: the branch alone.
   */
  includeChildren?: boolean;
  /** How many chosen options the trigger names before "+2 more". Defaults to 5. */
  maxVisibleChips?: number;
  /**
   * Any number of options, each row with a checkbox, and the list stays open.
   * Without `selectableBranches`, a branch's checkbox selects every leaf below
   * it and shows a dash while only some are.
   */
  multiple: true;
  /** Called with every selected value, and the options they belong to. */
  onValueChange?: (values: string[], options: CascaderOption[]) => void;
  /** The selected values when controlled. */
  value?: readonly string[];
}

/** One value, or several with `multiple`. */
export type CascaderProps = CascaderMultipleProps | CascaderSingleProps;

/** The props both kinds share, with the value always as a list. */
const selectionOf = (props: CascaderProps) =>
  props.multiple
    ? {
        controlled: props.value,
        initial: props.defaultValue ?? [],
        notify: (values: string[]) => {
          props.onValueChange?.(
            values,
            values.flatMap(
              value => findCascaderPath(props.options, value).at(-1) ?? [],
            ),
          );
        },
      }
    : {
        controlled:
          props.value === undefined
            ? undefined
            : props.value === null
              ? []
              : [props.value],
        initial:
          typeof props.defaultValue === "string" ? [props.defaultValue] : [],
        notify: (values: string[], path: CascaderOption[]) => {
          props.onValueChange?.(values[0] ?? null, path);
        },
      };

const useCascaderValue = (props: CascaderProps) => {
  const { controlled, initial, notify } = selectionOf(props);
  const { multiple = false, options } = props;
  const [uncontrolled, setUncontrolled] =
    React.useState<readonly string[]>(initial);
  const values = controlled ?? uncontrolled;
  const single = multiple ? undefined : values[0];
  const selectedPath = React.useMemo(
    () => (single === undefined ? [] : findCascaderPath(options, single)),
    [options, single],
  );

  const commit = (path: CascaderOption[]) => {
    const leaf = path.at(-1);
    const next = leaf ? [leaf.value] : [];
    setUncontrolled(next);
    notify(next, path);
  };
  const toggle = (choices: readonly string[]) => {
    const next = toggleCascaderChoices(values, choices);
    setUncontrolled(next);
    notify(next, []);
  };

  return { commit, selectedPath, toggle, values };
};

const useCascader = (props: CascaderProps, isDrill: boolean) => {
  const {
    expandTrigger = "click",
    multiple = false,
    options,
    placeholder,
    searchable = false,
    selectableBranches = false,
    separator = " / ",
  } = props;
  const branchLabel = props.multiple ? undefined : props.branchLabel;
  const includeChildren =
    !selectableBranches || Boolean(props.multiple && props.includeChildren);
  const listboxBaseId = React.useId();
  const shouldReduceMotion = useReducedMotion();
  const { commit, selectedPath, toggle, values } = useCascaderValue(props);
  const [open, setOpen] = React.useState(false);
  const [activePath, setActivePath] = React.useState<string[]>([]);
  // Do not move the focused row underneath a keyboard user.
  const keyboard = React.useRef(false);
  const [direction, setDirection] = React.useState<-1 | 0 | 1>(0);
  const [query, setQuery] = React.useState("");
  const columns = cascaderColumns(options, activePath);
  const pendingFocus = React.useRef<null | {
    panel: Element | null;
    pick: "active" | "first";
  }>(null);

  // The next animation frame can arrive before React mounts the new column.
  React.useLayoutEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target) focusOption(target.panel, activePath.length, target.pick);
  }, [activePath]);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setActivePath(selectedPath.slice(0, -1).map(option => option.value));
      setQuery("");
      setDirection(0);
    }
    setOpen(next);
  };

  const commitAndClose = (path: CascaderOption[]) => {
    commit(path);
    setOpen(false);
  };

  const move = (panel: Element | null, forward: boolean) => {
    if (keyboard.current || shouldReduceMotion) {
      setDirection(0);
    } else {
      setDirection(forward === Boolean(panel && isRtl(panel)) ? -1 : 1);
    }
  };

  const openBranch = (
    level: number,
    option: CascaderOption,
    panel: Element | null,
    focusNext: boolean,
  ) => {
    move(panel, true);
    setActivePath(current => [...current.slice(0, level), option.value]);
    pendingFocus.current = focusNext ? { panel, pick: "first" } : null;
  };

  const goBack = (panel: Element | null) => {
    move(panel, false);
    pendingFocus.current = { panel, pick: "active" };
    setActivePath(current => current.slice(0, -1));
  };

  const pathTo = (level: number, option: CascaderOption) => [
    ...columns
      .slice(0, level)
      .map((column, index) =>
        column.find(node => node.value === activePath[index]),
      )
      .filter(node => node !== undefined),
    option,
  ];

  const choose = (
    level: number,
    option: CascaderOption,
    panel: Element | null,
  ) => {
    if (option.disabled) return;

    if (isCascaderBranch(option)) {
      openBranch(level, option, panel, isDrill);

      return;
    }

    if (multiple) toggle([option.value]);
    else commitAndClose(pathTo(level, option));
  };

  return {
    activePath,
    branchLabel,
    choose,
    columnId: (level: number) => `${listboxBaseId}-column-${level}`,
    columns,
    commit,
    commitAndClose,
    direction,
    expandTrigger,
    goBack,
    handleOpenChange,
    includeChildren,
    isDrill,
    multiple,
    onKeyboard: () => {
      keyboard.current = true;
    },
    onPointer: () => {
      keyboard.current = false;
    },
    open,
    openBranch,
    pathTo,
    placeholder,
    query,
    results:
      searchable && query
        ? searchCascader(options, query, 50, selectableBranches)
        : null,
    searchable,
    selectableBranches,
    selectedPath,
    selectedValues: new Set(
      multiple ? values : selectedPath.map(option => option.value),
    ),
    separator,
    setQuery,
    toggle,
    transition: direction ? PANEL_TRANSITION : { duration: 0 },
    values,
  };
};

type CascaderController = ReturnType<typeof useCascader>;

/**
 * A listbox whose highlight glides between options, like the AdminCP sidebar:
 * one layer slides with the mouse and snaps to keyboard focus, taking each
 * option's tint. Moved in the DOM, so hovering never re-renders the list.
 * Touch keeps the options' own pressed state.
 */
const GlideListbox = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => {
  const indicatorRef = React.useRef<HTMLSpanElement>(null);

  const show = (target: EventTarget | null, pointer = false) => {
    const indicator = indicatorRef.current;
    const item =
      target instanceof Element
        ? target.closest<HTMLElement>('[role="option"]:not([disabled])')
        : null;
    if (!indicator) return;
    if (!item) {
      indicator.style.opacity = "0";
      indicator.dataset.shown = "";

      return;
    }
    // Appear in place; only an already visible highlight slides.
    indicator.style.transitionProperty = !pointer
      ? "none"
      : indicator.dataset.shown
        ? ""
        : "opacity";
    indicator.style.translate = `${item.offsetLeft}px ${item.offsetTop}px`;
    indicator.style.width = `${item.offsetWidth}px`;
    indicator.style.height = `${item.offsetHeight}px`;
    indicator.style.backgroundColor =
      item.style.getPropertyValue("--cascader-tint");
    indicator.style.opacity = "1";
    indicator.dataset.shown = "true";
  };

  return (
    <div
      className={cn("relative", className)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) show(null);
      }}
      onFocus={event => {
        if (event.target.matches(":focus-visible")) show(event.target);
      }}
      onPointerLeave={event => {
        const focused = event.currentTarget.querySelector(":focus-visible");
        show(focused, !focused);
      }}
      onPointerOver={event => {
        // Gaps and the divider between rows keep the highlight where it is,
        // so it slides across them; leaving the list hides it.
        if (
          event.pointerType === "mouse" &&
          event.target instanceof Element &&
          event.target.closest('[role="option"]:not([disabled])')
        ) {
          show(event.target, true);
        }
      }}
      {...props}
    >
      <span
        aria-hidden
        className="bg-accent ease-fluid pointer-events-none absolute top-0 left-0 rounded-sm opacity-0 transition-[translate,opacity,background-color] duration-150 motion-reduce:transition-opacity"
        data-slot="cascader-highlight"
        ref={indicatorRef}
      />
      {children}
    </div>
  );
};

/** Tints an option's row with its own color. */
const CascaderOptionLabel = ({
  description,
  icon,
  label,
  wraps = false,
}: {
  description?: React.ReactNode;
  icon?: React.ReactNode;
  label: React.ReactNode;
  /** Shows the whole label on several lines instead of cutting its end. */
  wraps?: boolean;
}) => (
  <>
    {icon ? (
      <span aria-hidden className="flex shrink-0">
        {icon}
      </span>
    ) : null}
    {description ? (
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        <span className="text-muted-foreground truncate text-xs leading-relaxed font-normal">
          {description}
        </span>
      </span>
    ) : (
      <span
        className={cn("min-w-0 flex-1", wraps ? "wrap-break-word" : "truncate")}
      >
        {label}
      </span>
    )}
  </>
);

/** A branch's count and chevron, or a check on the one chosen leaf. */
const CascaderOptionEnd = ({
  count,
  isSelected,
  selectedBelow = 0,
}: {
  /** Set only on a branch row. */
  count?: number;
  isSelected: boolean;
  /** How many options below a branch are selected, with `multiple`. */
  selectedBelow?: number;
}) => {
  const t = useTranslations("core.global");

  if (count !== undefined) {
    return (
      <span className="text-muted-foreground flex shrink-0 items-center gap-0.5 text-xs tabular-nums">
        {selectedBelow > 0 ? (
          <span className="bg-primary/10 text-foreground rounded-full px-1.5 py-0.5 font-medium">
            {t.rich("selected_count", {
              count: selectedBelow,
              number: (chunks): React.ReactNode => chunks,
            })}
          </span>
        ) : (
          <span aria-hidden>{count}</span>
        )}
        <CaretRightIcon aria-hidden className="size-4 rtl:rotate-180" />
      </span>
    );
  }

  return isSelected ? (
    <span className="text-primary shrink-0">
      <CheckIcon aria-hidden className="size-4" />
    </span>
  ) : null;
};

/** How one option row relates to the open path and the chosen value. */
const cascaderOptionState = (
  cascader: CascaderController,
  option: CascaderOption,
  level: CascaderLevel,
  chooses: boolean,
) => {
  const isBranch = !chooses && isCascaderBranch(option);
  const inColumn = !chooses && typeof level === "number";

  return {
    isActive: inColumn && cascader.activePath[level] === option.value,
    isBranch,
    isSelected: inColumn
      ? cascader.selectedValues.has(option.value)
      : cascader.values.includes(option.value),
    opensOnHover:
      cascader.expandTrigger === "hover" && isBranch && !cascader.isDrill,
  };
};

const cascaderOptionClassName = (option: CascaderOption, chosen: boolean) =>
  cn(
    menuRowClassName,
    "w-full text-start disabled:pointer-events-none disabled:opacity-50",
    option.color
      ? "text-foreground data-[active=true]:bg-(--cascader-tint) pointer-coarse:active:bg-(--cascader-tint)"
      : "hover:text-accent-foreground focus-visible:text-accent-foreground pointer-coarse:active:bg-accent data-[active=true]:bg-accent/60",
    (!!option.icon || !!option.description) && "gap-2.5",
    chosen && "font-medium",
  );

/** What a row's checkbox selects, its state, and what is selected below it. */
const cascaderRowChoices = (
  {
    includeChildren,
    multiple,
    selectableBranches,
    selectedValues,
  }: CascaderController,
  option: CascaderOption,
  choices: readonly string[] | undefined,
) => {
  if (!multiple) return null;
  const isBranch = isCascaderBranch(option);
  const own =
    choices ??
    (isBranch && includeChildren
      ? cascaderChoices(option, selectableBranches)
      : [option.value]);

  return {
    check: cascaderCheck(own, selectedValues),
    choices: own,
    selectedBelow: isBranch
      ? cascaderChoices(option, selectableBranches).filter(
          value => value !== option.value && selectedValues.has(value),
        ).length
      : 0,
  };
};

const CascaderOptionItem = ({
  cascader,
  choices,
  chooses = false,
  isTabStop,
  label,
  level,
  onSelect,
  option,
}: {
  cascader: CascaderController;
  /** With `multiple`, what the row selects when it is not just itself. */
  choices?: readonly string[];
  /** The row that chooses an open branch itself, not one that opens it. */
  chooses?: boolean;
  isTabStop: boolean;
  label: React.ReactNode;
  level: CascaderLevel;
  onSelect: (panel: Element | null) => void;
  option: CascaderOption;
}) => {
  const { isActive, isBranch, isSelected, opensOnHover } = cascaderOptionState(
    cascader,
    option,
    level,
    chooses,
  );
  const row = cascaderRowChoices(cascader, option, choices);
  const toggle = row
    ? () => {
        cascader.toggle(row.choices);
      }
    : undefined;
  const isChosen = row ? row.check !== false : isSelected;

  return (
    <button
      aria-checked={row?.check}
      aria-controls={
        isActive && !cascader.isDrill && typeof level === "number"
          ? cascader.columnId(level + 1)
          : undefined
      }
      aria-current={isActive || undefined}
      aria-selected={row ? row.check === true : isSelected}
      className={cascaderOptionClassName(option, isChosen && !isBranch)}
      data-active={isActive || (!row && isSelected && !isBranch)}
      data-cascader-level={level}
      disabled={option.disabled}
      onClick={event => {
        // A branch opens, unless its checkbox was hit.
        if (
          toggle &&
          (!isBranch ||
            (event.target instanceof Element &&
              event.target.closest("[data-cascader-check]")))
        ) {
          toggle();
        } else {
          onSelect(panelOf(event.currentTarget));
        }
      }}
      onKeyDown={event => {
        handleCascaderOptionKeyDown(event, {
          goBack: cascader.goBack,
          isDrill: cascader.isDrill,
          level,
          openBranch: cascader.openBranch,
          option,
          searchable: cascader.searchable,
          toggle,
        });
      }}
      onKeyUp={event => {
        // Firefox would still click on the key's release.
        if (toggle && event.key === " ") event.preventDefault();
      }}
      onMouseEnter={event => {
        if (opensOnHover && typeof level === "number" && !isActive) {
          cascader.openBranch(
            level,
            option,
            panelOf(event.currentTarget),
            false,
          );
        }
      }}
      role="option"
      style={cascaderTintStyle(option.color)}
      tabIndex={isTabStop ? 0 : -1}
      type="button"
    >
      {row ? (
        // As tall as the row and up to its edge, so it is easy to hit.
        <span
          className="-my-1.5 -ms-2.5 flex items-center self-stretch ps-2.5 pe-1 pointer-coarse:pe-2"
          data-cascader-check=""
        >
          <CheckboxVisual checked={row.check} />
        </span>
      ) : null}
      <CascaderOptionLabel
        description={chooses ? undefined : option.description}
        icon={option.icon}
        label={label}
        wraps={level === "search"}
      />
      <CascaderOptionEnd
        count={isBranch ? (option.children?.length ?? 0) : undefined}
        isSelected={!row && isSelected}
        selectedBelow={row?.selectedBelow}
      />
    </button>
  );
};

const listClassName =
  "flex max-h-[min(--spacing(72),calc(var(--available-height)---spacing(24)))] flex-col overflow-y-auto overscroll-contain p-1.25";

const CascaderColumn = ({
  cascader,
  column,
  level,
}: {
  cascader: CascaderController;
  column: CascaderOption[];
  level: number;
}) => {
  const t = useTranslations("core.global");
  const parent = cascader.columns[level - 1]?.find(
    node => node.value === cascader.activePath[level - 1],
  );
  const choosableParent =
    cascader.multiple || cascader.selectableBranches ? parent : undefined;
  const firstEnabled = column.find(option => !option.disabled);

  return (
    <GlideListbox
      aria-label={
        level === 0
          ? (cascader.placeholder ?? t("select_option"))
          : parent?.label
      }
      className={listClassName}
      aria-multiselectable={cascader.multiple || undefined}
      id={cascader.columnId(level)}
      role="listbox"
    >
      {choosableParent ? (
        <>
          <CascaderOptionItem
            cascader={cascader}
            choices={
              cascader.multiple
                ? cascaderChoices(choosableParent, cascader.selectableBranches)
                : undefined
            }
            chooses
            isTabStop
            label={
              cascader.multiple
                ? t("select_branch", { label: choosableParent.label })
                : (cascader.branchLabel?.(choosableParent) ??
                  t("choose_branch", { label: choosableParent.label }))
            }
            level={level}
            onSelect={() => {
              cascader.commitAndClose(
                cascader.pathTo(level - 1, choosableParent),
              );
            }}
            option={{
              ...choosableParent,
              children: undefined,
              // The header above already shows it.
              icon: cascader.multiple ? undefined : choosableParent.icon,
            }}
          />
          <span
            aria-hidden
            className={cn(menuSeparatorClassName, "shrink-0")}
          />
        </>
      ) : null}
      {column.map(option => (
        <CascaderOptionItem
          cascader={cascader}
          isTabStop={!choosableParent && option === firstEnabled}
          key={option.value}
          label={option.label}
          level={level}
          onSelect={panel => {
            cascader.choose(level, option, panel);
          }}
          option={option}
        />
      ))}
    </GlideListbox>
  );
};

const CascaderSearchResults = ({
  cascader,
  results,
}: {
  cascader: CascaderController;
  results: CascaderOption[][];
}) => {
  const t = useTranslations("core.global");

  if (results.length === 0) {
    return (
      <p
        className={cn(
          "text-muted-foreground px-3 py-6 text-center text-sm",
          !cascader.isDrill && "w-80",
        )}
      >
        {t("results_not_found")}
      </p>
    );
  }

  const firstEnabled = results.find(path => !path.at(-1)?.disabled);

  return (
    <GlideListbox
      aria-label={t("search_placeholder")}
      aria-multiselectable={cascader.multiple || undefined}
      className={cn(listClassName, !cascader.isDrill && "w-80")}
      role="listbox"
    >
      {results.map(path => {
        const leaf = path.at(-1);
        if (!leaf) return null;

        return (
          <CascaderOptionItem
            cascader={cascader}
            isTabStop={path === firstEnabled}
            key={leaf.value}
            label={
              path.length > 1 ? (
                <>
                  <span className="text-muted-foreground">
                    {path
                      .slice(0, -1)
                      .map(node => node.label)
                      .join(cascader.separator)}
                    {cascader.separator}
                  </span>
                  {leaf.label}
                </>
              ) : (
                leaf.label
              )
            }
            level="search"
            onSelect={() => {
              cascader.commitAndClose(path);
            }}
            option={{ ...leaf, children: undefined, description: null }}
          />
        );
      })}
    </GlideListbox>
  );
};

const CascaderDrillView = ({ cascader }: { cascader: CascaderController }) => {
  const t = useTranslations("core.global");
  const { activePath, columns, direction, transition } = cascader;
  const level = columns.length - 1;
  const parent = columns[level - 1]?.find(
    node => node.value === activePath[level - 1],
  );

  return (
    <MotionFeatures>
      <AutoHeight instant={!direction}>
        <div className="relative overflow-hidden">
          <AnimatePresence custom={direction} initial={false} mode="popLayout">
            <PresentColumn
              animate="center"
              className="bg-popover text-popover-foreground w-full"
              custom={direction}
              exit="exit"
              initial="enter"
              key={activePath.slice(0, level).join("/") || "root"}
              transition={
                direction ? { ...transition, delay: 0.07 } : transition
              }
              variants={DRILL_VARIANTS}
            >
              {parent && (
                <button
                  className="bg-muted/50 text-muted-foreground hover:bg-accent focus-visible:bg-accent focus-visible:outline-ring flex min-h-9 w-full cursor-pointer items-center gap-2 border-b px-3.5 py-1.5 text-start text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:min-h-11"
                  onClick={event => {
                    cascader.goBack(panelOf(event.currentTarget));
                  }}
                  type="button"
                >
                  <CaretLeftIcon
                    aria-hidden
                    className="size-4 rtl:rotate-180"
                  />
                  <span className="sr-only">{t("go_back")}: </span>
                  <span className="text-foreground min-w-0 flex-1 truncate font-medium">
                    {parent.label}
                  </span>
                </button>
              )}
              <CascaderColumn
                cascader={cascader}
                column={columns[level] ?? []}
                level={level}
              />
            </PresentColumn>
          </AnimatePresence>
        </div>
      </AutoHeight>
    </MotionFeatures>
  );
};

const CascaderColumnsView = ({
  cascader,
}: {
  cascader: CascaderController;
}) => (
  <MotionFeatures>
    <div
      className={cn(
        "relative flex max-w-(--available-width) overflow-x-auto overflow-y-hidden [--column-width:--spacing(56)]",
        cascader.direction !== 0 &&
          "ease-fluid motion-safe:transition-[width] motion-safe:duration-200",
      )}
      style={{
        width: `calc(var(--column-width) * ${cascader.columns.length})`,
      }}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {cascader.columns.map((column, level) => (
          <PresentColumn
            animate={{ opacity: 1, x: 0 }}
            className="bg-popover text-popover-foreground w-(--column-width) shrink-0 border-e last:border-e-0"
            exit={{ opacity: 0, transition: { duration: 0 } }}
            initial={{ opacity: 0, x: -8 * cascader.direction }}
            key={["root", ...cascader.activePath.slice(0, level)].join("/")}
            transition={cascader.transition}
          >
            <CascaderColumn cascader={cascader} column={column} level={level} />
          </PresentColumn>
        ))}
      </AnimatePresence>
    </div>
  </MotionFeatures>
);

const CascaderSearchInput = ({
  cascader,
}: {
  cascader: CascaderController;
}) => {
  const t = useTranslations("core.global");

  return (
    <div className="relative p-2">
      <MagnifyingGlassIcon
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2"
        weight="duotone"
      />
      <Input
        aria-label={t("search_placeholder")}
        className="h-9 ps-8"
        data-cascader-search=""
        onChange={event => {
          cascader.setQuery(event.target.value);
        }}
        onKeyDown={event => {
          if (event.key !== "ArrowDown") return;

          event.preventDefault();
          // Drill shows only the open level; columns start at the first.
          focusOption(
            panelOf(event.currentTarget),
            cascader.results
              ? "search"
              : cascader.isDrill
                ? cascader.columns.length - 1
                : 0,
            "active",
          );
        }}
        placeholder={t("search_placeholder")}
        type="text"
        value={cascader.query}
      />
    </div>
  );
};

const CascaderPanel = ({ cascader }: { cascader: CascaderController }) => {
  if (cascader.results) {
    return (
      <CascaderSearchResults cascader={cascader} results={cascader.results} />
    );
  }

  return cascader.isDrill ? (
    <CascaderDrillView cascader={cascader} />
  ) : (
    <CascaderColumnsView cascader={cascader} />
  );
};

const CascaderBody = ({ cascader }: { cascader: CascaderController }) => (
  <div
    data-slot="cascader-panel"
    onKeyDownCapture={cascader.onKeyboard}
    onPointerDownCapture={cascader.onPointer}
    onPointerOverCapture={cascader.onPointer}
  >
    {cascader.searchable && <CascaderSearchInput cascader={cascader} />}
    <CascaderPanel cascader={cascader} />
  </div>
);

/** The trigger's text: the full path inline, or the leaf under its trail when stacked. */
const CascaderValue = ({
  cascader,
  reserveClear,
  stacked,
}: {
  cascader: CascaderController;
  /** Leaves room for the clear button that sits over the trigger's end. */
  reserveClear: boolean;
  stacked: boolean;
}) => {
  const t = useTranslations("core.global");
  const { selectedPath, separator } = cascader;
  const labels = selectedPath.map(option => option.label);

  if (stacked) {
    return (
      <span
        className={cn("flex min-w-0 flex-1 flex-col", reserveClear && "me-7")}
        data-slot="cascader-value"
      >
        {labels.length > 1 ? (
          <span className="text-muted-foreground truncate text-xs leading-relaxed">
            {labels.slice(0, -1).join(separator)}
          </span>
        ) : null}
        <span className="text-foreground truncate font-medium">
          {labels.at(-1)}
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "min-w-0 flex-1 truncate",
        labels.length === 0 && "text-muted-foreground",
        reserveClear && "me-7",
      )}
      data-slot="cascader-value"
    >
      {labels.length > 0 ? (
        <>
          <span className="text-muted-foreground">
            {labels.length > 1 &&
              labels.slice(0, -1).join(separator) + separator}
          </span>
          {labels.at(-1)}
        </>
      ) : (
        (cascader.placeholder ??
        t(cascader.multiple ? "select_options" : "select_option"))
      )}
    </span>
  );
};

/** Keeps keyboard focus in the field once the focused chip is gone. */
const focusAfterRemoval = (button: HTMLButtonElement) => {
  const field = button.closest("[data-slot=cascader]");
  const buttons = [
    ...(field?.querySelectorAll<HTMLButtonElement>("[data-cascader-remove]") ??
      []),
  ];
  const position = buttons.indexOf(button);
  const target =
    buttons[position + 1] ??
    buttons[position - 1] ??
    field?.querySelector<HTMLButtonElement>("[data-slot=popover-trigger]");

  target?.focus();
};

/**
 * The chosen options as chips in their colors, the rest as a count. They lie
 * over the trigger and let clicks through, so only a chip's own button doesn't
 * open the panel.
 */
const CascaderChips = ({
  disabled,
  max,
  onRemove,
  options,
  reserveClear,
}: {
  disabled: boolean;
  max: number;
  onRemove: (value: string) => void;
  options: CascaderOption[];
  reserveClear: boolean;
}) => {
  const t = useTranslations("core.global");
  const hidden = options.length - max;

  return (
    <div
      className={cn(
        "pointer-events-none relative flex min-h-10 min-w-0 flex-wrap items-center gap-1.5 py-1.25 ps-1.5 pe-9",
        reserveClear && "pe-16",
        disabled && "opacity-60",
      )}
      data-slot="cascader-value"
    >
      {options.slice(0, max).map(({ color, icon, label, value }) => (
        <span
          className={cn(
            "text-foreground flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium pointer-coarse:h-9",
            color ? "bg-(--cascader-tint)" : "bg-muted",
            !!icon && "ps-1",
            !disabled && "pe-1",
          )}
          key={value}
          style={cascaderTintStyle(color)}
        >
          {icon ? (
            <span
              aria-hidden
              className="flex size-5 shrink-0 items-center justify-center overflow-hidden *:max-h-full *:max-w-full"
            >
              {icon}
            </span>
          ) : null}
          <span aria-hidden className="truncate">
            {label}
          </span>
          {disabled ? null : (
            <button
              aria-label={t("remove_named", { name: label })}
              className="text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:outline-ring active:bg-foreground/15 pointer-events-auto flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm focus-visible:outline-2 pointer-coarse:size-7"
              data-cascader-remove
              onClick={event => {
                focusAfterRemoval(event.currentTarget);
                onRemove(value);
              }}
              type="button"
            >
              <XIcon aria-hidden className="size-3.5" />
            </button>
          )}
        </span>
      ))}
      {hidden > 0 ? (
        <span aria-hidden className="text-muted-foreground text-sm">
          {t("more_count", { count: hidden })}
        </span>
      ) : null}
    </div>
  );
};

const CascaderTrigger = ({
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-labelledby": ariaLabelledBy,
  cascader,
  className,
  chosenOptions,
  disabled,
  display,
  id,
  maxVisibleChips,
  showClear,
}: Pick<
  CascaderBaseProps,
  "aria-describedby" | "aria-invalid" | "aria-labelledby" | "className" | "id"
> & {
  cascader: CascaderController;
  /** Every chosen option, with `multiple`. */
  chosenOptions: CascaderOption[];
  disabled: boolean;
  display: "inline" | "stacked";
  maxVisibleChips: number;
  showClear: boolean;
}) => {
  const t = useTranslations("core.global");
  const hasChips = chosenOptions.length > 0;
  const hasValue = cascader.selectedPath.length > 0 || hasChips;
  const chosen = cascader.selectedPath.at(-1);
  const stacked = display === "stacked" && hasValue;
  const canClear = showClear && hasValue && !disabled;

  return (
    <div className={cn("relative w-full", className)} data-slot="cascader">
      <PickerTrigger
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-labelledby={ariaLabelledBy}
        className={cn(
          stacked && "h-auto min-h-11 py-1.5 ps-2",
          hasChips && "absolute inset-0 h-full",
          // The chosen option's color washes in from the start edge.
          chosen?.color &&
            "bg-[linear-gradient(to_right,var(--cascader-tint),transparent_70%)] hover:border-(--cascader-edge) rtl:bg-[linear-gradient(to_left,var(--cascader-tint),transparent_70%)]",
        )}
        disabled={disabled}
        id={id}
        style={
          chosen?.color
            ? ({
                ...cascaderTintStyle(chosen.color),
                "--cascader-edge": `color-mix(in oklch, ${chosen.color} 40%, var(--border))`,
              } as React.CSSProperties)
            : undefined
        }
      >
        {chosen?.icon ? (
          <span aria-hidden className="me-1 flex shrink-0">
            {chosen.icon}
          </span>
        ) : null}
        {hasChips ? (
          <span className="sr-only">
            {chosenOptions.map(option => option.label).join(", ")}
          </span>
        ) : (
          <CascaderValue
            cascader={cascader}
            reserveClear={canClear}
            stacked={stacked}
          />
        )}
      </PickerTrigger>
      {hasChips ? (
        <CascaderChips
          disabled={disabled}
          max={maxVisibleChips}
          onRemove={value => cascader.toggle([value])}
          options={chosenOptions}
          reserveClear={canClear}
        />
      ) : null}
      {canClear && (
        <PickerClear label={t("clear")} onClear={() => cascader.commit([])} />
      )}
    </div>
  );
};

/**
 * A popover picker for an option in a tree, or several with `multiple`,
 * controlled (`value`) or uncontrolled (`defaultValue`). Only leaves can be
 * chosen unless `selectableBranches` is set; options may carry an `icon`, a
 * `color` that tints their row (and the trigger while chosen), and a
 * `description`.
 *
 * @example
 * ```tsx
 * <Cascader
 *   aria-labelledby="forum-label"
 *   display="stacked"
 *   onValueChange={setForum}
 *   options={[{ label: "Gear", value: "1", icon: <GearIcon />, color: "#3b82f6",
 *     children: [{ label: "Grinders", value: "2" }] }]}
 *   searchable
 *   selectableBranches
 *   value={forum}
 * />
 *
 * <Cascader multiple onValueChange={setForums} options={forums} value={chosen} />
 * ```
 */
const Cascader = (props: CascaderProps) => {
  const {
    className,
    disabled = false,
    id,
    layout = "drill",
    options,
    showClear = false,
  } = props;
  const isMobile = useIsMobile();
  const isDrill = isMobile || layout === "drill";
  const cascader = useCascader(props, isDrill);
  const chosenOptions = cascader.multiple
    ? cascader.values.flatMap(
        value => findCascaderPath(options, value).at(-1) ?? [],
      )
    : [];

  return (
    <Popover onOpenChange={cascader.handleOpenChange} open={cascader.open}>
      <CascaderTrigger
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        aria-labelledby={props["aria-labelledby"]}
        cascader={cascader}
        chosenOptions={chosenOptions}
        className={className}
        disabled={disabled}
        display={props.multiple ? "inline" : (props.display ?? "inline")}
        id={id}
        maxVisibleChips={props.multiple ? (props.maxVisibleChips ?? 5) : 0}
        showClear={showClear}
      />
      <PopoverContent
        align="start"
        className={cn(
          "w-auto gap-0 overflow-x-hidden rounded-lg p-0",
          isDrill && "w-(--anchor-width)",
        )}
      >
        <CascaderBody cascader={cascader} />
      </PopoverContent>
    </Popover>
  );
};

/** The cascader's list alone, one level at a time, to put in your own popup. */
const CascaderMenu = (props: CascaderProps) => (
  <CascaderBody cascader={useCascader(props, true)} />
);

export { Cascader, CascaderMenu };
