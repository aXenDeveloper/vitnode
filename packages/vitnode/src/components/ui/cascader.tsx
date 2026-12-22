import {
  CaretDownIcon,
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

import {
  cascaderColumns,
  type CascaderLevel,
  type CascaderOption,
  findCascaderPath,
  focusLater,
  focusOption,
  handleCascaderOptionKeyDown,
  isCascaderBranch,
  isRtl,
  panelOf,
  searchCascader,
} from "./cascader-utils";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export type { CascaderOption } from "./cascader-utils";

const PANEL_TRANSITION = { type: "spring", duration: 0.3, bounce: 0 } as const;

const DRILL_VARIANTS = {
  center: { opacity: 1, x: "0%" },
  enter: (offset: number) => ({ opacity: 0, x: `${offset * 40}%` }),
  exit: (offset: number) => ({ opacity: 0, x: `${offset * -40}%` }),
};

const PresentColumn = (props: React.ComponentProps<typeof m.div>) => {
  const isPresent = useIsPresent();

  return <m.div inert={!isPresent} {...props} />;
};

interface CascaderProps {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-labelledby"?: string;
  /**
   * With `selectableBranches`, the label of the row that chooses an open
   * branch itself, e.g. `option => \`Post in ${option.label}\``. Defaults to
   * "Choose {label}".
   */
  branchLabel?: (option: CascaderOption) => React.ReactNode;
  className?: string;
  /** The selected leaf's `value` when uncontrolled. Defaults to `null`. */
  defaultValue?: null | string;
  disabled?: boolean;
  /**
   * How the trigger shows the choice: `"inline"` (default) joins the path
   * with `separator`; `"stacked"` puts the ancestors in a small line above the
   * chosen option's label and icon.
   */
  display?: "inline" | "stacked";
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
  /**
   * Called with the chosen leaf's `value` (or `null` when cleared) and the path
   * of options leading to it.
   */
  onValueChange?: (value: null | string, path: CascaderOption[]) => void;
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
   * Lets an option with children be chosen too, not only leaves: an open
   * branch starts with a row that chooses it, and search finds branches.
   * Defaults to `false`.
   */
  selectableBranches?: boolean;
  /**
   * Joins the labels of the selected path on the trigger. Defaults to `" / "`.
   */
  separator?: string;
  /** Shows a button that clears the selection. Defaults to `false`. */
  showClear?: boolean;
  /** The selected leaf's `value` when controlled; `null` for none. */
  value?: null | string;
}

const useCascaderValue = ({
  defaultValue,
  onValueChange,
  options,
  value: valueProp,
}: Pick<CascaderProps, "onValueChange" | "options" | "value"> & {
  defaultValue: null | string;
}) => {
  const [uncontrolledValue, setUncontrolledValue] =
    React.useState(defaultValue);
  const value = valueProp === undefined ? uncontrolledValue : valueProp;
  const selectedPath = React.useMemo(
    () => (value === null ? [] : findCascaderPath(options, value)),
    [options, value],
  );

  const commit = (path: CascaderOption[]) => {
    const leaf = path.at(-1) ?? null;
    setUncontrolledValue(leaf?.value ?? null);
    onValueChange?.(leaf?.value ?? null, path);
  };

  return { commit, selectedPath, value };
};

const useCascader = ({
  branchLabel,
  expandTrigger,
  isDrill,
  options,
  placeholder,
  searchable,
  selectableBranches,
  separator,
  ...valueOptions
}: Pick<
  CascaderProps,
  "branchLabel" | "onValueChange" | "options" | "placeholder" | "value"
> & {
  defaultValue: null | string;
  expandTrigger: "click" | "hover";
  isDrill: boolean;
  searchable: boolean;
  selectableBranches: boolean;
  separator: string;
}) => {
  const listboxBaseId = React.useId();
  const shouldReduceMotion = useReducedMotion();
  const { commit, selectedPath, value } = useCascaderValue({
    options,
    ...valueOptions,
  });
  const [open, setOpen] = React.useState(false);
  const [activePath, setActivePath] = React.useState<string[]>([]);
  const [direction, setDirection] = React.useState<-1 | 1>(1);
  const [query, setQuery] = React.useState("");
  const columns = cascaderColumns(options, activePath);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setActivePath(selectedPath.slice(0, -1).map(option => option.value));
      setQuery("");
      setDirection(1);
    }
    setOpen(next);
  };

  const commitAndClose = (path: CascaderOption[]) => {
    commit(path);
    setOpen(false);
  };

  const openBranch = (
    level: number,
    option: CascaderOption,
    panel: Element | null,
    focusNext: boolean,
  ) => {
    setDirection(panel && isRtl(panel) ? -1 : 1);
    setActivePath(current => [...current.slice(0, level), option.value]);
    if (focusNext) focusLater(panel, level + 1, "first");
  };

  const goBack = (panel: Element | null) => {
    setDirection(panel && isRtl(panel) ? 1 : -1);
    focusLater(panel, Math.max(0, activePath.length - 1), "active");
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

    commitAndClose(pathTo(level, option));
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
    isDrill,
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
    selectedValues: new Set(selectedPath.map(option => option.value)),
    separator,
    setQuery,
    transition: shouldReduceMotion ? { duration: 0 } : PANEL_TRANSITION,
    value,
  };
};

type CascaderController = ReturnType<typeof useCascader>;

/**
 * A listbox whose highlight glides between options, like the AdminCP sidebar:
 * one layer follows the mouse and keyboard focus, sliding and taking each
 * option's tint. Moved in the DOM, so hovering never re-renders the list.
 * Touch keeps the options' own pressed state.
 */
const GlideListbox = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => {
  const indicatorRef = React.useRef<HTMLSpanElement>(null);

  const show = (target: EventTarget | null) => {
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
    indicator.style.transitionProperty = indicator.dataset.shown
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
        show(focused);
      }}
      onPointerOver={event => {
        // Gaps and the divider between rows keep the highlight where it is,
        // so it slides across them; leaving the list hides it.
        if (
          event.pointerType === "mouse" &&
          event.target instanceof Element &&
          event.target.closest('[role="option"]:not([disabled])')
        ) {
          show(event.target);
        }
      }}
      {...props}
    >
      <span
        aria-hidden
        className="bg-accent ease-fluid pointer-events-none absolute top-0 left-0 rounded-sm opacity-0 transition-[translate,width,height,opacity,background-color] duration-200 motion-reduce:transition-[opacity,background-color]"
        data-slot="cascader-highlight"
        ref={indicatorRef}
      />
      {children}
    </div>
  );
};

/** Tints an option's row with its own color. */
const tintStyle = (color: null | string | undefined) =>
  color
    ? ({
        "--cascader-tint": `color-mix(in oklch, ${color} 14%, transparent)`,
      } as React.CSSProperties)
    : undefined;

/** An option row's icon, label and, when it has one, description. */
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

/** A branch's child count and chevron, or a check on the chosen leaf. */
const CascaderOptionEnd = ({
  count,
  isSelected,
}: {
  /** Set only on a branch row. */
  count?: number;
  isSelected: boolean;
}) => {
  if (count !== undefined) {
    return (
      <span className="text-muted-foreground flex shrink-0 items-center gap-0.5 text-xs tabular-nums">
        <span aria-hidden>{count}</span>
        <CaretRightIcon aria-hidden className="size-4 rtl:rotate-180" />
      </span>
    );
  }

  return isSelected ? (
    <CheckIcon aria-hidden className="size-4 shrink-0" />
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
      : option.value === cascader.value,
    opensOnHover:
      cascader.expandTrigger === "hover" && isBranch && !cascader.isDrill,
  };
};

const cascaderOptionClassName = (option: CascaderOption, chosen: boolean) =>
  cn(
    "relative flex w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm transition-colors duration-150 ease-out outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:py-2.5",
    option.color
      ? "text-foreground data-[active=true]:bg-(--cascader-tint) pointer-coarse:active:bg-(--cascader-tint)"
      : "hover:text-accent-foreground focus-visible:text-accent-foreground pointer-coarse:active:bg-accent data-[active=true]:bg-accent/60",
    (!!option.icon || !!option.description) && "gap-2.5",
    chosen && "font-medium",
  );

const CascaderOptionItem = ({
  cascader,
  chooses = false,
  index,
  label,
  level,
  onSelect,
  option,
}: {
  cascader: CascaderController;
  /** The row that chooses an open branch itself, not one that opens it. */
  chooses?: boolean;
  index: number;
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

  return (
    <button
      aria-controls={
        isActive && !cascader.isDrill && typeof level === "number"
          ? cascader.columnId(level + 1)
          : undefined
      }
      aria-current={isActive || undefined}
      aria-selected={isSelected}
      className={cascaderOptionClassName(option, isSelected && !isBranch)}
      data-active={isActive || (isSelected && !isBranch)}
      data-cascader-level={level}
      disabled={option.disabled}
      onClick={event => {
        onSelect(panelOf(event.currentTarget));
      }}
      onKeyDown={event => {
        handleCascaderOptionKeyDown(event, {
          goBack: cascader.goBack,
          isDrill: cascader.isDrill,
          level,
          openBranch: cascader.openBranch,
          option,
          searchable: cascader.searchable,
        });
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
      style={tintStyle(option.color)}
      tabIndex={index === 0 ? 0 : -1}
      type="button"
    >
      <CascaderOptionLabel
        description={chooses ? undefined : option.description}
        icon={option.icon}
        label={label}
        wraps={level === "search"}
      />
      <CascaderOptionEnd
        count={isBranch ? (option.children?.length ?? 0) : undefined}
        isSelected={isSelected}
      />
    </button>
  );
};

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
  const choosableParent = cascader.selectableBranches ? parent : undefined;

  return (
    <GlideListbox
      aria-label={
        level === 0
          ? (cascader.placeholder ?? t("select_option"))
          : parent?.label
      }
      className="flex max-h-[min(--spacing(72),calc(var(--available-height)---spacing(14)))] flex-col overflow-y-auto overscroll-contain p-1"
      id={cascader.columnId(level)}
      role="listbox"
    >
      {choosableParent ? (
        <>
          <CascaderOptionItem
            cascader={cascader}
            chooses
            index={0}
            label={
              cascader.branchLabel?.(choosableParent) ??
              t("choose_branch", { label: choosableParent.label })
            }
            level={level}
            onSelect={() => {
              cascader.commitAndClose(
                cascader.pathTo(level - 1, choosableParent),
              );
            }}
            option={{ ...choosableParent, children: undefined }}
          />
          <span
            aria-hidden
            className="border-foreground/15 mx-2 my-1 shrink-0 border-t border-dashed"
          />
        </>
      ) : null}
      {column.map((option, index) => (
        <CascaderOptionItem
          cascader={cascader}
          index={choosableParent ? index + 1 : index}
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

  return (
    <GlideListbox
      aria-label={t("search_placeholder")}
      className={cn(
        "flex max-h-[min(--spacing(72),calc(var(--available-height)---spacing(14)))] flex-col overflow-y-auto overscroll-contain p-1",
        !cascader.isDrill && "w-80",
      )}
      role="listbox"
    >
      {results.map((path, index) => {
        const leaf = path.at(-1);
        if (!leaf) return null;

        return (
          <CascaderOptionItem
            cascader={cascader}
            index={index}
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
      <div className="relative overflow-hidden">
        <AnimatePresence custom={direction} initial={false} mode="popLayout">
          <PresentColumn
            animate="center"
            className="w-full"
            custom={direction}
            exit="exit"
            initial="enter"
            key={activePath.slice(0, level).join("/") || "root"}
            transition={transition}
            variants={DRILL_VARIANTS}
          >
            {parent && (
              <button
                className="hover:bg-accent text-muted-foreground focus-visible:bg-accent flex w-full items-center gap-1 border-b px-2 py-2 text-start text-sm outline-none"
                onClick={event => {
                  cascader.goBack(panelOf(event.currentTarget));
                }}
                type="button"
              >
                <CaretLeftIcon aria-hidden className="size-4 rtl:rotate-180" />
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
    </MotionFeatures>
  );
};

const CascaderColumnsView = ({
  cascader,
}: {
  cascader: CascaderController;
}) => (
  <MotionFeatures>
    <div className="flex max-w-(--available-width) overflow-x-auto overflow-y-hidden">
      <AnimatePresence initial={false}>
        {cascader.columns.map((column, level) => (
          <PresentColumn
            animate={{ opacity: 1, x: 0 }}
            className="w-56 shrink-0 border-e last:border-e-0"
            exit={{ opacity: 0, x: -8 * cascader.direction }}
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
    <div className="flex items-center gap-2 border-b px-3">
      <MagnifyingGlassIcon
        aria-hidden
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
      <input
        aria-label={t("search_placeholder")}
        className="placeholder:text-muted-foreground h-9 min-w-0 flex-1 bg-transparent text-base outline-none pointer-fine:text-sm"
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
      {labels.length > 0
        ? labels.join(separator)
        : (cascader.placeholder ?? t("select_option"))}
    </span>
  );
};

const CascaderTrigger = ({
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  "aria-labelledby": ariaLabelledBy,
  cascader,
  className,
  disabled,
  display,
  id,
  showClear,
}: Pick<
  CascaderProps,
  "aria-describedby" | "aria-invalid" | "aria-labelledby" | "className" | "id"
> & {
  cascader: CascaderController;
  disabled: boolean;
  display: "inline" | "stacked";
  showClear: boolean;
}) => {
  const t = useTranslations("core.global");
  const hasValue = cascader.selectedPath.length > 0;
  const chosen = cascader.selectedPath.at(-1);
  const stacked = display === "stacked" && hasValue;
  const canClear = showClear && hasValue && !disabled;

  return (
    <div className={cn("relative w-full", className)} data-slot="cascader">
      <PopoverTrigger
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-labelledby={ariaLabelledBy}
        className={cn(
          "border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 hover:bg-muted dark:bg-input/30 dark:hover:bg-input/50 bg-card flex w-full items-center justify-between gap-1.5 rounded-md border py-2 ps-2.5 pe-2 text-start text-sm whitespace-nowrap shadow-xs transition-[color,border-color,box-shadow] outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3",
          stacked ? "min-h-11 py-1.5 ps-2" : "h-9",
          // The chosen option's color washes in from the start edge.
          chosen?.color &&
            "bg-[linear-gradient(to_right,var(--cascader-tint),transparent_70%)] hover:border-(--cascader-edge) rtl:bg-[linear-gradient(to_left,var(--cascader-tint),transparent_70%)]",
        )}
        disabled={disabled}
        id={id}
        style={
          chosen?.color
            ? ({
                ...tintStyle(chosen.color),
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
        <CascaderValue
          cascader={cascader}
          reserveClear={canClear}
          stacked={stacked}
        />
        <CaretDownIcon
          aria-hidden
          className={cn(
            "text-muted-foreground ease-fluid pointer-events-none size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
            cascader.open && "rotate-180",
          )}
        />
      </PopoverTrigger>
      {canClear && (
        <button
          aria-label={t("clear")}
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 active:bg-muted absolute inset-y-0 end-8 my-auto flex size-6 items-center justify-center rounded-sm outline-none after:absolute after:-inset-2 focus-visible:ring-3 pointer-coarse:after:-inset-2.5 [&_svg_path[opacity]]:hidden"
          onClick={() => {
            cascader.commit([]);
          }}
          type="button"
        >
          <XIcon aria-hidden className="size-3.5" />
        </button>
      )}
    </div>
  );
};

/**
 * A popover picker for one option in a tree, controlled (`value`) or
 * uncontrolled (`defaultValue`). Only leaves can be chosen unless
 * `selectableBranches` is set; options may carry an `icon`, a `color` that
 * tints their row (and the trigger while chosen), and a `description`.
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
 * ```
 */
const Cascader = ({
  branchLabel,
  defaultValue = null,
  disabled = false,
  display = "inline",
  expandTrigger = "click",
  layout = "drill",
  onValueChange,
  options,
  placeholder,
  searchable = false,
  selectableBranches = false,
  separator = " / ",
  showClear = false,
  value,
  ...triggerProps
}: CascaderProps) => {
  const isMobile = useIsMobile();
  const isDrill = isMobile || layout === "drill";
  const cascader = useCascader({
    branchLabel,
    defaultValue,
    expandTrigger,
    isDrill,
    onValueChange,
    options,
    placeholder,
    searchable,
    selectableBranches,
    separator,
    value,
  });

  return (
    <Popover onOpenChange={cascader.handleOpenChange} open={cascader.open}>
      <CascaderTrigger
        cascader={cascader}
        disabled={disabled}
        display={display}
        showClear={showClear}
        {...triggerProps}
      />
      <PopoverContent
        align="start"
        className={cn(
          "w-auto gap-0 overflow-x-hidden p-0",
          isDrill && "w-(--anchor-width)",
        )}
      >
        <div data-slot="cascader-panel">
          {searchable && <CascaderSearchInput cascader={cascader} />}
          <CascaderPanel cascader={cascader} />
        </div>
      </PopoverContent>
    </Popover>
  );
};

export { Cascader };
