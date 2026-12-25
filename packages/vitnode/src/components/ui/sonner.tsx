import {
  CheckCircleIcon,
  InfoIcon,
  SpinnerGapIcon,
  WarningIcon,
  XCircleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { Toaster as Sonner, type ToasterProps, useSonner } from "sonner";

import { useTheme } from "../theme-provider";
import { Avatar, AvatarFallback, AvatarImage } from "./avatar";
import { Button, buttonVariants } from "./button";
import { popupSurfaceClassName } from "./menu-styles";

type ToastClassNames = NonNullable<
  NonNullable<ToasterProps["toastOptions"]>["classNames"]
>;

const toastClassNames: ToastClassNames = {
  toast: cn(
    popupSurfaceClassName,
    "group/toast focus-visible:outline-ring flex w-(--width) flex-wrap items-start gap-2 rounded-xl p-3 focus-visible:outline-2 focus-visible:outline-offset-2",
    "*:transition-opacity *:duration-200 data-[expanded=false]:data-[front=false]:*:opacity-0 motion-reduce:*:transition-none",
  ),
  icon: cn(
    "relative flex size-5 shrink-0 items-center justify-center [&>svg]:size-4.5",
    "has-data-[slot=avatar]:size-9",
    "group-data-[type=info]/toast:text-primary group-data-[type=success]/toast:text-success group-data-[type=warning]/toast:text-warn group-data-[type=error]/toast:text-destructive",
  ),
  content:
    "flex min-w-0 grow basis-28 flex-col gap-0.5 self-center wrap-anywhere",
  title: "text-sm leading-5 font-medium text-pretty",
  description: "text-muted-foreground text-sm leading-relaxed text-pretty",
  actionButton: cn(
    buttonVariants({ size: "sm", variant: "secondary" }),
    "h-auto min-h-8 max-w-full self-center py-1 wrap-anywhere whitespace-normal",
    "group-data-[type=info]/toast:bg-primary/10 group-data-[type=info]/toast:text-primary group-data-[type=info]/toast:hover:bg-primary/20",
    "group-data-[type=success]/toast:bg-success-soft group-data-[type=success]/toast:text-success group-data-[type=success]/toast:hover:bg-success/20",
    "group-data-[type=warning]/toast:bg-warn-soft group-data-[type=warning]/toast:text-warn group-data-[type=warning]/toast:hover:bg-warn/20",
    "group-data-[type=error]/toast:bg-destructive-soft group-data-[type=error]/toast:text-destructive group-data-[type=error]/toast:hover:bg-destructive/20",
  ),
  cancelButton: cn(
    buttonVariants({ size: "sm", variant: "ghost" }),
    "h-auto min-h-8 max-w-full self-center py-1 wrap-anywhere whitespace-normal",
  ),
  closeButton: cn(
    "bg-popover text-muted-foreground hover:text-foreground absolute -end-1.5 -top-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full border shadow-xs transition-opacity duration-150 after:absolute after:-inset-2 pointer-coarse:after:-inset-3 [&_svg_path[opacity]]:hidden [&>svg]:size-3",
    "focus-visible:outline-ring opacity-0 group-focus-within/toast:opacity-100 group-hover/toast:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none pointer-coarse:opacity-100",
  ),
};

const mergeClassNames = (overrides: ToastClassNames = {}) => {
  const merged: ToastClassNames = { ...overrides };

  for (const key of Object.keys(toastClassNames) as (keyof ToastClassNames)[]) {
    merged[key] = cn(toastClassNames[key], overrides[key]);
  }

  return merged;
};

// Sonner owns the clock and both pseudo-elements on the toast itself (swipe
// and stack hit areas). Draw inside its content so the close button can overflow.
const timerStyles = `
@keyframes vitnode-toast-time {
  to { transform: scaleX(0) }
}
@media (prefers-reduced-motion: no-preference) {
  [data-sonner-toast][data-timed] > [data-content]::after {
    content: "";
    position: absolute;
    pointer-events: none;
    inset-inline: calc(var(--spacing) * 3.5);
    bottom: 0;
    height: 1px;
    background: currentColor;
    opacity: .16;
    transform-origin: left;
    animation: vitnode-toast-time var(--toast-duration) linear forwards;
    animation-play-state: var(--toast-clock, running);
  }
  [data-sonner-toaster][dir=rtl] [data-timed] > [data-content]::after {
    transform-origin: right;
  }
  [data-sonner-toast][data-expanded=true]:not([data-always-expanded]),
  [data-sonner-toaster]:is(:hover, :active, :focus-within),
  [data-toasts-hidden] {
    --toast-clock: paused;
  }
}
`;

// Sonner treats a zero duration as unset.
const toastDuration = (ms?: number) => (ms === 0 ? undefined : ms);

// Sonner exposes duration in useSonner and position/index on the rendered
// stack. Keep the duration on the keyed toast, so reordering never restarts it.
const useToastTimers = ({
  id,
  position,
  expand,
  duration,
  toastOptions,
}: ToasterProps) => {
  const region = React.useRef<HTMLElement>(null);
  const { toasts } = useSonner();
  const fallback = toastDuration(toastOptions?.duration ?? duration) ?? 4000;

  React.useEffect(() => {
    const syncVisibility = () =>
      region.current?.toggleAttribute("data-toasts-hidden", document.hidden);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () =>
      document.removeEventListener("visibilitychange", syncVisibility);
  }, []);

  React.useLayoutEffect(() => {
    const stacks = region.current?.querySelectorAll<HTMLElement>(
      "[data-sonner-toaster]",
    );
    if (!stacks?.length) return;
    const active = toasts.filter(toast =>
      id ? toast.toasterId === id : !toast.toasterId,
    );
    for (const stack of stacks) {
      const side = `${stack.dataset.yPosition}-${stack.dataset.xPosition}`;
      const items = active.filter(
        toast => (toast.position ?? position) === side,
      );
      // Programmatic dismissals leave a node behind during the exit animation.
      const nodes = stack.querySelectorAll<HTMLElement>(
        ":scope > [data-sonner-toast]",
      );
      let index = 0;
      for (const node of nodes) {
        if (nodes.length > items.length && node.dataset.removed === "true")
          continue;
        const toast = items[index++];
        const ms = toastDuration(toast?.duration) ?? fallback;
        const timed =
          !!toast && toast.type !== "loading" && Number.isFinite(ms) && ms > 0;
        node.toggleAttribute("data-timed", timed);
        node.toggleAttribute("data-always-expanded", !!expand);
        if (timed) node.style.setProperty("--toast-duration", `${ms}ms`);
      }
    }
  }, [expand, fallback, id, position, toasts]);

  return region;
};

/**
 * The app's toast region. A bottom hairline counts down finite toasts unless
 * reduced motion is enabled. Every toast gets a close button by default. Pass
 * `closeButton={false}` to turn it off. `toast.custom()` content draws its own
 * with {@link ToastCloseButton}, since Sonner leaves custom toasts without one.
 */
const Toaster = ({
  closeButton = true,
  position = "top-right",
  toastOptions,
  ...props
}: ToasterProps) => {
  const { theme = "system" } = useTheme();
  const region = useToastTimers({ ...props, position, toastOptions });

  return (
    <>
      <style href="vitnode-toast-time" precedence="vitnode-toast-time">
        {timerStyles}
      </style>
      <Sonner
        className="toaster group"
        closeButton={closeButton}
        icons={{
          success: <CheckCircleIcon aria-hidden weight="duotone" />,
          info: <InfoIcon aria-hidden weight="duotone" />,
          warning: <WarningIcon aria-hidden weight="duotone" />,
          error: <XCircleIcon aria-hidden weight="duotone" />,
          loading: <SpinnerGapIcon aria-hidden className="animate-spin" />,
          close: <XIcon aria-hidden />,
        }}
        position={position}
        ref={region}
        style={
          {
            "--normal-bg": "var(--popover)",
            "--normal-bg-hover": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
            "--normal-border-hover": "var(--border)",
          } as React.CSSProperties
        }
        theme={theme as ToasterProps["theme"]}
        toastOptions={{
          unstyled: true,
          ...toastOptions,
          classNames: mergeClassNames(toastOptions?.classNames),
        }}
        {...props}
      />
    </>
  );
};

/**
 * An avatar for a toast; without `src` it shows `fallback` or the first
 * letter of `alt`.
 */
const ToastAvatar = ({
  alt,
  fallback,
  size,
  src,
}: {
  alt: string;
  fallback?: React.ReactNode;
  size?: React.ComponentProps<typeof Avatar>["size"];
  src?: null | string;
}) => (
  <Avatar size={size}>
    {src ? <AvatarImage alt={alt} src={src} /> : null}
    <AvatarFallback>{fallback ?? alt.charAt(0).toUpperCase()}</AvatarFallback>
  </Avatar>
);

interface ToastMessageAction {
  label: string;
  onClick: () => void;
  variant?: "default" | "outline" | "secondary";
}

/**
 * Rich toast content: an avatar, a title with an optional `time`, an
 * optional `description`, and action buttons. Render it with `toast.custom()`
 * from `sonner`.
 */
const ToastMessage = ({
  actions = [],
  avatar,
  description,
  time,
  title,
}: {
  actions?: ToastMessageAction[];
  /** A picture with its fallback, or an avatar of your own. */
  avatar: React.ComponentProps<typeof ToastAvatar> | React.ReactElement;
  description?: React.ReactNode;
  time?: React.ReactNode;
  title: React.ReactNode;
}) => (
  <div className="flex w-full items-start gap-3" data-slot="toast-message">
    {React.isValidElement(avatar) ? (
      avatar
    ) : (
      <ToastAvatar {...avatar} size="lg" />
    )}
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <p className="truncate text-sm font-medium">{title}</p>
        {!!time && (
          <span className="text-muted-foreground shrink-0 text-xs">{time}</span>
        )}
      </div>
      {!!description && (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      )}
      {actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {actions.map(action => (
            <Button
              key={action.label}
              onClick={action.onClick}
              size="sm"
              variant={action.variant ?? "default"}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  </div>
);

/**
 * The close button Sonner draws on its own toasts, for `toast.custom()` ones,
 * which Sonner leaves without it. Render it beside the content, not inside a
 * button, so it pins to the toast's corner.
 */
const ToastCloseButton = ({
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "children" | "type"> & {
  "aria-label": string;
}) => (
  <button
    className={cn(toastClassNames.closeButton, className)}
    data-close-button=""
    type="button"
    {...props}
  >
    <XIcon aria-hidden />
  </button>
);

export { ToastAvatar, ToastCloseButton, Toaster, ToastMessage };
