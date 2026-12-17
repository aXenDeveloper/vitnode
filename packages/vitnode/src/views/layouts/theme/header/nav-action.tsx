import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemAction, NavItemPanelProps } from "@/lib/nav-items";
import type { NavigationIcon } from "@/lib/navigation";

import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { UnreadCountBadge } from "@/views/notifications/unread-count-badge";

import { MobileNavTabLens } from "./mobile-nav/mobile-nav-lens";
import { MobileNavIcon } from "./mobile-nav/mobile-nav-parts";
import { NavPreviewContext } from "./nav-preview-context";
import { RingingIcon } from "./ringing-icon";

const BADGE_CLASS_NAME =
  "bg-destructive absolute h-4 min-w-4 rounded-full px-1 text-xs leading-none font-semibold text-white tabular-nums";

/** An action item as a surface renders it: its behaviour, label and icon. */
export interface NavActionView {
  action: NavItemAction;
  icon?: NavigationIcon;
  /** Unique on the page; also the badge's test id prefix. */
  id: string;
  label: string;
}

// Safari has no `requestIdleCallback`.
const IDLE_FALLBACK_MS = 1500;
const IDLE_TIMEOUT_MS = 4000;

const PanelFallback = () => (
  <div className="flex flex-col gap-2 p-3">
    <Skeleton className="h-6 w-32" />
    <Skeleton className="h-9 w-full" />
    <Skeleton className="h-40 w-full" />
  </div>
);

/** The item's panel, suspended while a lazy one loads. */
const ActionPanel = ({
  action: { panel: Panel },
  ...props
}: NavItemPanelProps & { action: NavItemAction }) => (
  <React.Suspense fallback={<PanelFallback />}>
    <Panel {...props} />
  </React.Suspense>
);

const noPrepare = () => {};
const useNoPrepare = () => noPrepare;

/** The item's `usePrepare`, or a no-op for items without one. */
const usePrepareOf = (action: NavItemAction) => {
  const usePrepare = action.usePrepare ?? useNoPrepare;

  return usePrepare();
};

const useAccessibleName = (label: string, count: number) => {
  const t = useTranslations("core.global.mobile_nav");

  return count > 0 ? t("with_count", { count, label }) : label;
};

/**
 * An action item in the header, next to search: an icon button with the
 * item's count badge that opens its panel in a popover. Renders nothing while
 * the item's `useStatus` returns `null`.
 */
export const NavActionHeaderButton = ({
  className,
  item,
}: {
  className?: string;
  item: NavActionView;
}) => {
  const status = item.action.useStatus();
  const prepare = usePrepareOf(item.action);
  const [open, setOpen] = React.useState(false);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const count = status?.count ?? 0;
  const fallbackName = useAccessibleName(item.label, count);
  if (!status) return null;

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label={status.label ?? fallbackName}
            className={cn("relative", className)}
            data-nav-action={item.id}
            onFocus={prepare}
            onPointerEnter={prepare}
            size="icon"
            variant="ghost"
          />
        }
      >
        <RingingIcon count={count}>
          <MobileNavIcon icon={item.icon} label={item.label} />
        </RingingIcon>
        <UnreadCountBadge
          className={cn(BADGE_CLASS_NAME, "-end-0.5 -top-0.5")}
          count={count}
          testId={`${item.id}-badge`}
        />
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="bg-popover ring-border w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0 backdrop-blur-none sm:w-96"
        // The panel itself takes focus: its first control may carry a tooltip
        // that would pop open over the trigger and swallow the first Escape.
        initialFocus={popupRef}
        ref={popupRef}
      >
        <ActionPanel
          action={item.action}
          close={() => {
            setOpen(false);
          }}
          surface="popover"
          Title={PopoverTitle}
        />
      </PopoverContent>
    </Popover>
  );
};

/**
 * An action item in the mobile bottom bar: a tab with the item's count badge
 * that opens its panel in a drawer from the bottom. In the AdminCP preview it
 * only shows. Renders nothing while the item's `useStatus` returns `null`.
 */
export const NavActionTab = ({
  className,
  item,
  labelClassName,
}: {
  className: string;
  item: NavActionView;
  labelClassName: string;
}) => {
  const t = useTranslations("core.global.mobile_nav");
  const isPreview = React.use(NavPreviewContext);
  const status = item.action.useStatus();
  const prepare = usePrepareOf(item.action);
  const [open, setOpen] = React.useState(false);
  const visible = status !== null;

  // A tap gives no hover warning, so prepare once the page is idle: the panel
  // then opens without suspending and can focus its input inside the tap.
  React.useEffect(() => {
    // The bottom bar stays mounted behind sm:hidden on desktop. Its actions
    // still prepare on focus or press if the viewport later narrows.
    if (isPreview || !visible || !window.matchMedia("(width < 40rem)").matches)
      return;
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(prepare, IDLE_FALLBACK_MS);

      return () => window.clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(prepare, {
      timeout: IDLE_TIMEOUT_MS,
    });

    return () => window.cancelIdleCallback(handle);
  }, [isPreview, prepare, visible]);

  if (!status) return null;
  const count = status.count ?? 0;

  return (
    <li className="flex min-w-0 flex-1">
      <button
        aria-expanded={open}
        aria-haspopup="dialog"
        className={className}
        data-nav-id={item.id}
        onClick={() => {
          if (!isPreview) setOpen(true);
        }}
        onFocus={isPreview ? undefined : prepare}
        onPointerDown={isPreview ? undefined : prepare}
        type="button"
      >
        <MobileNavTabLens id={item.id} open={open} />
        <span className="relative flex">
          <RingingIcon count={count}>
            <MobileNavIcon
              className="size-6"
              icon={item.icon}
              label={item.label}
            />
          </RingingIcon>
          <UnreadCountBadge
            className={cn(BADGE_CLASS_NAME, "-end-2 -top-1")}
            count={count}
            testId={`${item.id}-tab-badge`}
          />
        </span>
        <span className={labelClassName}>{item.label}</span>
        {count > 0 ? (
          <span className="sr-only">{t("count", { count })}</span>
        ) : null}
      </button>

      {isPreview ? null : (
        <Drawer onOpenChange={setOpen} open={open}>
          <DrawerContent
            aria-describedby={undefined}
            // The sheet takes the panel's frame color; its handle stays visible
            // on it. A share of the visible screen, so it shrinks above the
            // on-screen keyboard.
            className="bg-muted *:data-[slot=drawer-handle]:bg-foreground/20 max-h-[90%]"
          >
            <ActionPanel
              action={item.action}
              close={() => {
                setOpen(false);
              }}
              surface="drawer"
              Title={DrawerTitle}
            />
          </DrawerContent>
        </Drawer>
      )}
    </li>
  );
};
