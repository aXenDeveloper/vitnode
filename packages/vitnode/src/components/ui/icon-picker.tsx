import type { PhosphorIconWeight } from "@vitnode/api/lib/emoji-icon";

import { MagnifyingGlassIcon, ShapesIcon } from "@phosphor-icons/react/ssr";
import {
  humanizeIconName,
  PHOSPHOR_ICON_WEIGHTS,
} from "@vitnode/api/lib/emoji-icon";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { DynamicIcon } from "./dynamic-icon";
import { loadPhosphorIconCatalog } from "./icon-catalog";
import { Input } from "./input";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

const COLUMNS = 8;
const ROW_HEIGHT = 36;
const OVERSCAN_ROWS = 4;

// The grid only renders by whole rows, so a scroll that stays within the same
// rows needs no re-render.
const sameVisibleRows = (left: number, right: number, height: number) =>
  Math.floor(left / ROW_HEIGHT) === Math.floor(right / ROW_HEIGHT) &&
  Math.ceil((left + height) / ROW_HEIGHT) ===
    Math.ceil((right + height) / ROW_HEIGHT);

export const nextIconIndex = ({
  columns,
  count,
  index,
  isRtl,
  key,
}: {
  columns: number;
  count: number;
  index: number;
  isRtl: boolean;
  key: string;
}): null | number => {
  const rowStart = index - (index % columns);
  const step = (offset: number) => {
    const next = index + offset;

    return next >= 0 && next < count ? next : index;
  };

  switch (key) {
    case "ArrowDown":
      return step(columns);
    case "ArrowLeft":
      return step(isRtl ? 1 : -1);
    case "ArrowRight":
      return step(isRtl ? -1 : 1);
    case "ArrowUp":
      return step(-columns);
    case "End":
      return Math.min(rowStart + columns - 1, count - 1);
    case "Home":
      return rowStart;
    default:
      return null;
  }
};

const IconGrid = ({
  height,
  icons,
  onPreview,
  onSelect,
  search,
  value,
  weight,
}: {
  height: number;
  icons?: readonly string[];
  onPreview: (name: string | undefined) => void;
  onSelect: (name: string) => void;
  search: string;
  value?: string;
  weight: PhosphorIconWeight;
}) => {
  const t = useTranslations("core.global.emoji_icon_picker");
  const catalog = React.use(loadPhosphorIconCatalog());
  const selected = value && !icons ? catalog.canonicalIconName(value) : value;
  const names = React.useMemo(() => {
    if (!icons) return catalog.names;
    return catalog.allowed(icons);
  }, [catalog, icons]);
  const [scroll, setScroll] = React.useState({ search, top: 0 });
  const scrollTop = scroll.search === search ? scroll.top : 0;
  const [active, setActive] = React.useState({ index: 0, search });
  const containerRef = React.useRef<HTMLDivElement>(null);
  const focusPendingRef = React.useRef(false);

  const results = React.useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);

    return terms.length
      ? names.filter(name => catalog.matches(name, terms))
      : names;
  }, [catalog, names, search]);

  const activeIndex =
    active.search === search
      ? Math.min(active.index, Math.max(results.length - 1, 0))
      : 0;

  React.useEffect(() => {
    if (!focusPendingRef.current) return;
    focusPendingRef.current = false;

    containerRef.current
      ?.querySelector<HTMLElement>(`[data-icon-index="${activeIndex}"]`)
      ?.focus();
  }, [activeIndex]);

  const moveTo = (index: number) => {
    const container = containerRef.current;
    if (container) {
      const rowTop = Math.floor(index / COLUMNS) * ROW_HEIGHT;
      if (rowTop < container.scrollTop) {
        container.scrollTop = rowTop;
      } else if (rowTop + ROW_HEIGHT > container.scrollTop + height) {
        container.scrollTop = rowTop + ROW_HEIGHT - height;
      }
      setScroll({ search, top: container.scrollTop });
    }

    focusPendingRef.current = index !== activeIndex;
    setActive({ index, search });
  };

  if (!results.length) {
    return (
      <div
        className="text-muted-foreground flex items-center justify-center text-sm"
        style={{ height }}
      >
        {t("no_icons")}
      </div>
    );
  }

  const rowCount = Math.ceil(results.length / COLUMNS);
  const firstRow = Math.max(
    0,
    Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS,
  );
  const lastRow = Math.min(
    rowCount,
    Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN_ROWS,
  );

  const firstRendered = firstRow * COLUMNS;
  const tabbableIndex =
    activeIndex >= firstRendered && activeIndex < lastRow * COLUMNS
      ? activeIndex
      : firstRendered;

  return (
    <div
      className="overflow-y-auto overscroll-contain px-2"
      key={search}
      onKeyDown={event => {
        const next = nextIconIndex({
          columns: COLUMNS,
          count: results.length,
          index: activeIndex,
          isRtl: getComputedStyle(event.currentTarget).direction === "rtl",
          key: event.key,
        });
        if (next === null) return;

        event.preventDefault();
        moveTo(next);
      }}
      onMouseLeave={() => onPreview(undefined)}
      onScroll={event => {
        const top = event.currentTarget.scrollTop;
        setScroll(current =>
          current.search === search && sameVisibleRows(current.top, top, height)
            ? current
            : { search, top },
        );
      }}
      ref={containerRef}
      style={{ height }}
    >
      <div
        className="relative w-full"
        style={{ height: rowCount * ROW_HEIGHT }}
      >
        <div
          className="absolute inset-x-0 top-0 grid grid-cols-8"
          style={{ transform: `translateY(${firstRow * ROW_HEIGHT}px)` }}
        >
          {results.slice(firstRendered, lastRow * COLUMNS).map((name, at) => {
            const index = firstRendered + at;
            const label = humanizeIconName(name);

            return (
              <button
                aria-label={label}
                aria-pressed={selected === name}
                className={cn(
                  "text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:inset-ring-ring ease-fluid flex h-9 cursor-pointer items-center justify-center rounded-sm transition-[color,background-color,scale] duration-150 focus-visible:inset-ring-2 focus-visible:outline-none motion-safe:active:scale-95 motion-reduce:transition-none",
                  selected === name &&
                    "bg-primary/10 text-primary inset-ring-primary/30 inset-ring",
                )}
                data-icon-index={index}
                key={name}
                onClick={() => onSelect(name)}
                onFocus={() => {
                  onPreview(name);
                  if (index !== activeIndex) setActive({ index, search });
                }}
                onMouseEnter={() => onPreview(name)}
                tabIndex={index === tabbableIndex ? 0 : -1}
                title={label}
                type="button"
              >
                <DynamicIcon className="size-4.5" name={name} weight={weight} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/**
 * A searchable, virtualized grid of Phosphor icons with arrow-key navigation.
 * Calls `onSelect` with the picked icon's name and weight; `height` is the grid
 * height in pixels, default `288`. With more than one of `weights`, a
 * segmented control under the search switches the weight the grid shows and
 * the pick uses.
 */
export const IconPicker = ({
  autoFocus,
  height = 288,
  icons,
  onSelect,
  value,
  weight: initialWeight = "duotone",
  weights = PHOSPHOR_ICON_WEIGHTS,
}: {
  autoFocus?: boolean;
  height?: number;
  /** Only offer these icons (kebab-case Phosphor names); every icon when omitted. */
  icons?: readonly string[];
  onSelect: (name: string, weight: PhosphorIconWeight) => void;
  /** The picked icon's name, highlighted while the grid shows its weight. */
  value?: string;
  /** The weight the grid opens with, usually the picked icon's. */
  weight?: PhosphorIconWeight;
  /**
   * The weights to choose from, default both. Pass one (e.g. `["duotone"]`)
   * when the saved value cannot store a weight.
   */
  weights?: readonly PhosphorIconWeight[];
}) => {
  const t = useTranslations("core.global.emoji_icon_picker");
  const [search, setSearch] = React.useState("");
  const [preview, setPreview] = React.useState<string>();
  const [weight, setWeight] = React.useState<PhosphorIconWeight>(
    weights.includes(initialWeight) ? initialWeight : (weights[0] ?? "duotone"),
  );

  return (
    <div className="flex flex-col">
      <div className="relative p-2">
        <MagnifyingGlassIcon
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2"
          weight="duotone"
        />
        <Input
          aria-label={t("search_icons")}
          autoFocus={autoFocus}
          className="h-9 ps-8"
          onChange={event => setSearch(event.target.value)}
          placeholder={t("search_icons")}
          type="search"
          value={search}
        />
      </div>

      {weights.length > 1 ? (
        <div className="px-2 pb-2">
          <ToggleGroup
            aria-label={t("weight.label")}
            className="w-full"
            onValueChange={(next: string[]) => {
              const picked = weights.find(option => option === next[0]);

              if (picked) setWeight(picked);
            }}
            size="sm"
            value={[weight]}
          >
            {weights.map(option => (
              <ToggleGroupItem className="flex-1" key={option} value={option}>
                <ShapesIcon aria-hidden weight={option} />
                {t(`weight.${option}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}

      <React.Suspense
        fallback={
          <div
            className="text-muted-foreground flex items-center justify-center text-sm"
            style={{ height }}
          >
            {t("loading_icons")}
          </div>
        }
      >
        <IconGrid
          height={height}
          icons={icons}
          onPreview={setPreview}
          onSelect={name => onSelect(name, weight)}
          search={search}
          value={weight === initialWeight ? value : undefined}
          weight={weight}
        />
      </React.Suspense>

      <div className="bg-muted/50 text-foreground flex min-h-11 items-center border-t px-3 py-1">
        <span className="text-muted-foreground truncate text-xs">
          {preview ? humanizeIconName(preview) : t("hint_icon")}
        </span>
      </div>
    </div>
  );
};
