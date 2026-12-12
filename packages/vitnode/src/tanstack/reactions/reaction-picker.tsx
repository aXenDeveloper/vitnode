import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "cn";
import { SmilePlusIcon } from "lucide-react";
import {
  AnimatePresence,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type {
  ReactionCatalogItem,
  ReactionsCatalog,
  ReactionSummary,
} from "./query";

import { reactionTitle } from "./query";
import { REACTION_ICON_ATTRIBUTE } from "./reaction-flight";
import { ReactionIcon } from "./reaction-icon";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const STAGGER = 0.035;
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
const SPRING_BLOB = { damping: 34, mass: 0.6, stiffness: 520 };
const OUT = { duration: 0.14, ease: EASE_OUT } as const;
const FADE = { duration: 0.12, ease: EASE_OUT } as const;
const LIFTED = { scale: 1.25, y: -6 };
const NEIGHBOUR = { scale: 1.08, y: -2 };
const REST = { scale: 1, y: 0 };
/** The first option's centre sits over the trigger's: tray padding + half an option - half the trigger. */
const ALIGN_OFFSET = -8;

/**
 * The muted circle behind the hovered option. It glides between options and
 * stretches along the way, faster means wider.
 */
const HoverBlob = ({
  active,
  options,
  reduceMotion,
}: {
  active: null | number;
  options: React.RefObject<(HTMLButtonElement | null)[]>;
  reduceMotion: boolean;
}) => {
  const x = useSpring(0, SPRING_BLOB);
  const y = useSpring(0, SPRING_BLOB);
  const speed = useVelocity(x);
  const scaleX = useTransform(speed, value =>
    reduceMotion ? 1 : 1 + Math.min(Math.abs(value) / 2200, 0.45),
  );
  const scaleY = useTransform(scaleX, value => 1 - (value - 1) * 0.35);
  const shown = React.useRef(false);

  React.useLayoutEffect(() => {
    const option = active === null ? null : options.current[active];
    if (!option) {
      shown.current = false;

      return;
    }
    // The first hover lands in place; later ones glide from the last option.
    if (shown.current && !reduceMotion) {
      x.set(option.offsetLeft);
      y.set(option.offsetTop);
    } else {
      x.jump(option.offsetLeft);
      y.jump(option.offsetTop);
    }
    shown.current = true;
  }, [active, options, reduceMotion, x, y]);

  return (
    <m.span
      animate={{ opacity: active === null ? 0 : 1 }}
      aria-hidden="true"
      className="bg-muted pointer-events-none absolute top-0 left-0 size-9 rounded-full"
      initial={false}
      style={{ scaleX, scaleY, x, y }}
      transition={OUT}
    />
  );
};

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
  const delay = reduceMotion ? 0 : index * STAGGER;

  return (
    <m.button
      animate={{ opacity: 1, y: 0 }}
      aria-disabled={unavailable || undefined}
      aria-label={hint ? `${title}, ${hint}` : title}
      aria-pressed={mine}
      className={cn(
        "focus-visible:ring-ring/50 relative flex size-9 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2",
        mine && "bg-primary/10 ring-primary/40 ring-1",
        unavailable && "cursor-not-allowed",
      )}
      initial={{ opacity: 0, y: reduceMotion ? 0 : RISE }}
      onBlur={() => {
        onDeactivate(index);
      }}
      onClick={event => {
        if (unavailable) return;
        const icon = event.currentTarget.querySelector(
          `[${REACTION_ICON_ATTRIBUTE}]`,
        );
        onPick(icon?.getBoundingClientRect() ?? null);
      }}
      onFocus={event => {
        onFocusChange(index);
        // A mouse-opened tray focuses its first option too; only a visible
        // focus (keyboard) lifts it, the pointer does that on its own.
        if (event.currentTarget.matches(":focus-visible")) onActivate(index);
      }}
      onPointerEnter={event => {
        if (event.pointerType === "mouse") onActivate(index);
      }}
      ref={ref}
      tabIndex={tabbable ? 0 : -1}
      transition={{
        opacity: { ...FADE, delay },
        y: { ...SPRING_RISE, delay },
      }}
      type="button"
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
        transition={SPRING_HOVER}
      >
        <ReactionIcon className="size-6 text-2xl" reaction={item} />
      </m.span>
      <AnimatePresence>
        {lifted ? (
          <m.span
            animate={{ opacity: 1, y: 0 }}
            aria-hidden="true"
            className="border-border bg-popover text-popover-foreground pointer-events-none absolute bottom-full left-1/2 mb-2.5 -translate-x-1/2 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap shadow-sm"
            exit={{ opacity: 0, transition: OUT, y: reduceMotion ? 0 : 4 }}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
            transition={SPRING_HOVER}
          >
            {hint ? `${title} · ${hint}` : title}
          </m.span>
        ) : null}
      </AnimatePresence>
    </m.button>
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
}: {
  catalog: Pick<ReactionsCatalog, "items" | "maxPerItem">;
  disabled: boolean;
  onPick: (code: string, origin: DOMRect | null) => void;
  summary: ReactionSummary;
}) => {
  const t = useTranslations("core.reactions");
  const reduceMotion = useReducedMotion() ?? false;
  const [open, setOpen] = React.useState(false);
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
  const tabbable = focused ?? startIndex;

  const moveFocus = (index: number) => {
    const count = usable.length;
    options.current[(index + count) % count]?.focus();
  };

  return (
    <PopoverPrimitive.Root
      onOpenChange={next => {
        if (next) {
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
          render={
            <Button
              aria-label={t("add")}
              className="text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground size-7 rounded-full"
              disabled={disabled}
              size="icon-xs"
              variant="ghost"
            />
          }
        >
          <SmilePlusIcon aria-hidden="true" className="size-4.5" />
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
                      scale: reduceMotion ? 1 : 0.8,
                      transition: OUT,
                    }}
                    initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.6 }}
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
                    const forward = event.key === "ArrowRight";
                    if (forward || event.key === "ArrowLeft") {
                      event.preventDefault();
                      moveFocus(index + (forward ? 1 : -1));
                    } else if (event.key === "Home" || event.key === "End") {
                      event.preventDefault();
                      moveFocus(event.key === "Home" ? 0 : usable.length - 1);
                    }
                  }}
                  onPointerLeave={() => {
                    setActive(null);
                  }}
                  role="group"
                >
                  <HoverBlob
                    active={active}
                    options={options}
                    reduceMotion={reduceMotion}
                  />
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
                        reduceMotion={reduceMotion}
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
