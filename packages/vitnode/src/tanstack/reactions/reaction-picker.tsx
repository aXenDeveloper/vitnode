import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { SmileyStickerIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import type {
  ReactionCatalogItem,
  ReactionsCatalog,
  ReactionSummary,
} from "./query";
import type { HoverBlobProps } from "./reaction-hover-blob";

import { adjacentReactionRow } from "./picker-navigation";
import { reactionTitle } from "./query";
import { REACTION_ICON_ATTRIBUTE } from "./reaction-flight";
import { ReactionIcon } from "./reaction-icon";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const STAGGER = 0.035;
const MAX_STAGGER = 0.28;
const RISE = 12;
const SPRING_TRAY = {
  damping: 24,
  mass: 0.7,
  stiffness: 460,
  type: "spring",
} as const;
const SPRING_RISE = {
  damping: 22,
  mass: 0.6,
  stiffness: 520,
  type: "spring",
} as const;
const SPRING_HOVER = {
  damping: 26,
  mass: 0.5,
  stiffness: 600,
  type: "spring",
} as const;
const OUT = { duration: 0.14, ease: EASE_OUT } as const;
const FADE = { duration: 0.12, ease: EASE_OUT } as const;
const LIFTED = { scale: 1.25, y: -6 };
const NEIGHBOUR = { scale: 1.08, y: -2 };
const REST = { scale: 1, y: 0 };
/** The first option's centre sits over the trigger's: tray padding + half an option - half the trigger. */
const ALIGN_OFFSET = -8;

// Keep the options and keyboard controls usable while the decoration loads.
const NoHighlight = () => null;
const HoverBlob = React.lazy<React.ComponentType<HoverBlobProps>>(async () => {
  const blob = await import("./reaction-hover-blob").catch(() => null);
  return { default: blob?.default ?? NoHighlight };
});

const ReactionOption = ({
  active,
  hint,
  index,
  item,
  mine,
  onActivate,
  onDeactivate,
  onFocusChange,
  onPick,
  picked,
  reduceMotion,
  ref,
  tabbable,
  unavailable,
}: {
  active: null | number;
  hint: null | string;
  index: number;
  item: ReactionCatalogItem;
  mine: boolean;
  onActivate: (index: number) => void;
  onDeactivate: (index: number) => void;
  onFocusChange: (index: number) => void;
  onPick: (origin: DOMRect | null) => void;
  picked: boolean;
  reduceMotion: boolean;
  ref: (element: HTMLButtonElement | null) => void;
  tabbable: boolean;
  unavailable: boolean;
}) => {
  const locale = useLocale();
  const title = reactionTitle(item, locale);
  const lifted = active === index;
  const neighbour =
    active !== null && !lifted && Math.abs(active - index) === 1;
  const lift = reduceMotion
    ? REST
    : lifted
      ? LIFTED
      : neighbour
        ? NEIGHBOUR
        : REST;
  const delay = Math.min(index * STAGGER, MAX_STAGGER);

  return (
    <button
      aria-disabled={unavailable || undefined}
      aria-label={hint ? `${title}, ${hint}` : title}
      aria-pressed={mine}
      className={cn(
        "focus-visible:ring-ring/50 relative flex size-9 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 pointer-coarse:size-11",
        mine && "bg-primary/10 ring-primary/40 ring-1",
        unavailable && "cursor-not-allowed",
      )}
      onBlur={() => {
        onDeactivate(index);
      }}
      onClick={event => {
        if (unavailable) {
          // Touch has no hover label to say why.
          toast.info(title, { description: hint });

          return;
        }
        const icon = event.currentTarget.querySelector(
          `[${REACTION_ICON_ATTRIBUTE}]`,
        );
        onPick(icon?.getBoundingClientRect() ?? null);
      }}
      onFocus={event => {
        onFocusChange(index);
        // Show the label on keyboard focus as well as pointer hover.
        if (event.currentTarget.matches(":focus-visible")) onActivate(index);
      }}
      onPointerEnter={event => {
        if (event.pointerType === "mouse") onActivate(index);
      }}
      ref={ref}
      tabIndex={tabbable ? 0 : -1}
      type="button"
    >
      {/* Keep the button and focus ring in place while the icon rises. */}
      <m.span
        animate={{ opacity: 1, y: 0 }}
        className="inline-flex"
        initial={reduceMotion ? false : { opacity: 0, y: RISE }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : {
                opacity: { ...FADE, delay },
                y: { ...SPRING_RISE, delay },
              }
        }
      >
        <m.span
          animate={lift}
          className={cn(
            "inline-flex",
            unavailable && "opacity-40 grayscale",
            picked && "invisible",
          )}
          data-reaction-icon={item.code}
          initial={false}
          transition={reduceMotion ? { duration: 0 } : SPRING_HOVER}
        >
          <ReactionIcon className="size-6 text-2xl" reaction={item} />
        </m.span>
      </m.span>
      <AnimatePresence>
        {lifted ? (
          <m.span
            animate={{ opacity: 1, y: 0 }}
            aria-hidden="true"
            className="border-border bg-popover text-popover-foreground pointer-events-none absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-sm"
            exit={{ opacity: 0, transition: OUT, y: reduceMotion ? 0 : 4 }}
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            transition={reduceMotion ? { duration: 0 } : SPRING_HOVER}
          >
            {hint ? `${title} · ${hint}` : title}
          </m.span>
        ) : null}
      </AnimatePresence>
    </button>
  );
};

/**
 * The add-reaction button and its tray: the reactions the viewer may use rise
 * out of the button one by one, the hovered one lifts with its name above it,
 * and a picked one flies to its pill (`onPick` gets where it took off).
 * Arrow keys, Home and End move between reactions; Escape closes the tray.
 * Must render inside `MotionFeatures`.
 */
export const ReactionPicker = ({
  catalog,
  disabled,
  onPick,
  summary,
  triggerRef,
}: {
  catalog: Pick<ReactionsCatalog, "items" | "maxPerItem">;
  disabled: boolean;
  onPick: (code: string, origin: DOMRect | null) => void;
  summary: ReactionSummary;
  triggerRef?: React.Ref<HTMLButtonElement>;
}) => {
  const t = useTranslations("core.reactions");
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = React.useState(false);
  const [keyboard, setKeyboard] = React.useState(false);
  const [picked, setPicked] = React.useState<null | string>(null);
  const [active, setActive] = React.useState<null | number>(null);
  const [focused, setFocused] = React.useState<null | number>(null);
  const options = React.useRef<(HTMLButtonElement | null)[]>([]);
  const usable = catalog.items.filter(item => item.usable);
  const chosen = new Set(summary.viewer);
  const atCap =
    catalog.maxPerItem !== null &&
    catalog.maxPerItem > 1 &&
    summary.viewer.length >= catalog.maxPerItem;

  if (usable.length === 0) return null;

  const startIndex = Math.max(
    0,
    usable.findIndex(item => chosen.has(item.code)),
  );
  const tabbable =
    focused !== null && focused < usable.length ? focused : startIndex;

  const moveFocus = (index: number) => {
    const count = usable.length;
    setKeyboard(true);
    options.current[(index + count) % count]?.focus();
  };

  return (
    <PopoverPrimitive.Root
      onOpenChange={(next, { event }) => {
        if (next) {
          setKeyboard(
            event instanceof KeyboardEvent ||
              (event instanceof MouseEvent && event.detail === 0),
          );
          setPicked(null);
          setActive(null);
          setFocused(null);
        }
        setOpen(next);
      }}
      open={open}
    >
      <TooltipWithContent text={t("add")}>
        <PopoverPrimitive.Trigger
          ref={triggerRef}
          render={
            <Button
              aria-label={t("add")}
              className="text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground size-7 rounded-full pointer-coarse:size-11"
              disabled={disabled}
              focusableWhenDisabled
              size="icon-xs"
              variant="ghost"
            />
          }
        >
          <SmileyStickerIcon
            aria-hidden="true"
            className="size-4.5"
            weight="duotone"
          />
        </PopoverPrimitive.Trigger>
      </TooltipWithContent>
      <AnimatePresence>
        {open ? (
          <PopoverPrimitive.Portal keepMounted>
            <PopoverPrimitive.Positioner
              align="start"
              alignOffset={ALIGN_OFFSET}
              className="isolate z-50"
              collisionPadding={16}
              side="top"
              sideOffset={8}
            >
              <PopoverPrimitive.Popup
                className="bg-popover text-popover-foreground ring-foreground/10 max-w-[min(20rem,calc(100vw-2rem))] rounded-3xl p-1 shadow-lg ring-1 outline-hidden"
                initialFocus={() => options.current[startIndex] ?? true}
                render={
                  <m.div
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{
                      opacity: 0,
                      scale: reduceMotion || keyboard ? 1 : 0.99,
                      transition: OUT,
                    }}
                    initial={
                      keyboard
                        ? false
                        : { opacity: 0, scale: reduceMotion ? 1 : 0.97 }
                    }
                    style={{ transformOrigin: "var(--transform-origin)" }}
                    transition={{ ...SPRING_TRAY, opacity: FADE }}
                  />
                }
              >
                <PopoverPrimitive.Title className="sr-only">
                  {t("picker_title")}
                </PopoverPrimitive.Title>
                <div
                  aria-label={t("picker_title")}
                  className="relative flex flex-wrap"
                  onKeyDown={event => {
                    const index = options.current.findIndex(
                      option => option === event.target,
                    );
                    if (index === -1) return;
                    if (
                      event.key === "ArrowRight" ||
                      event.key === "ArrowLeft"
                    ) {
                      const rtl =
                        getComputedStyle(event.currentTarget).direction ===
                        "rtl";
                      const forward = (event.key === "ArrowRight") !== rtl;
                      event.preventDefault();
                      moveFocus(index + (forward ? 1 : -1));
                    } else if (
                      event.key === "ArrowUp" ||
                      event.key === "ArrowDown"
                    ) {
                      const top = options.current[0]?.offsetTop;
                      const columns = options.current.findIndex(
                        option => option !== null && option.offsetTop !== top,
                      );
                      if (columns <= 0) return;
                      event.preventDefault();
                      moveFocus(
                        adjacentReactionRow(
                          index,
                          usable.length,
                          columns,
                          event.key === "ArrowUp" ? "up" : "down",
                        ),
                      );
                    } else if (event.key === "Home" || event.key === "End") {
                      event.preventDefault();
                      moveFocus(event.key === "Home" ? 0 : usable.length - 1);
                    }
                  }}
                  onPointerMove={
                    keyboard ? () => setKeyboard(false) : undefined
                  }
                  onPointerLeave={() => {
                    setActive(null);
                  }}
                  role="group"
                >
                  <React.Suspense fallback={null}>
                    <HoverBlob
                      active={active}
                      options={options}
                      reduceMotion={reduceMotion || keyboard}
                    />
                  </React.Suspense>
                  {usable.map((item, index) => {
                    const mine = chosen.has(item.code);
                    const usedUp = !mine && item.remainingToday === 0;
                    const blocked = !mine && atCap;
                    const hint = usedUp
                      ? t("used_up")
                      : blocked
                        ? t("remove_one_first")
                        : item.remainingToday !== null && !mine
                          ? t("left_today", { count: item.remainingToday })
                          : null;

                    return (
                      <ReactionOption
                        active={active}
                        hint={hint}
                        index={index}
                        item={item}
                        key={item.code}
                        mine={mine}
                        onActivate={setActive}
                        onDeactivate={previous => {
                          setActive(current =>
                            current === previous ? null : current,
                          );
                        }}
                        onFocusChange={setFocused}
                        onPick={origin => {
                          setPicked(item.code);
                          setOpen(false);
                          onPick(item.code, origin);
                        }}
                        picked={picked === item.code}
                        reduceMotion={reduceMotion || keyboard}
                        ref={element => {
                          options.current[index] = element;
                        }}
                        tabbable={index === tabbable}
                        unavailable={usedUp || blocked}
                      />
                    );
                  })}
                </div>
              </PopoverPrimitive.Popup>
            </PopoverPrimitive.Positioner>
          </PopoverPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    </PopoverPrimitive.Root>
  );
};
