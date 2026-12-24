import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
} from "@/components/ui/input-group-layout";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { PendingDialog } from "@/components/ui/pending-dialog";
import { Skeleton } from "@/components/ui/skeleton";

import type { HeaderSearchDialog } from "./header-search-dialog";

import { useLocale } from "../i18n/locale";
import { useSearchDialog } from "./use-search-dialog";

const importHeaderSearchDialog = async () =>
  await import("./header-search-dialog");

const HeaderSearchSkeleton = () => {
  const t = useTranslations("core.global");

  return (
    <div
      aria-busy
      className="bg-muted ring-border rounded-xl p-1 shadow-xl ring-1"
    >
      <div className="bg-popover ring-border flex h-14 items-center gap-3 rounded-lg px-4 shadow-xs ring-1 sm:h-16 sm:px-5">
        <MagnifyingGlassIcon
          aria-hidden
          className="text-muted-foreground size-5 shrink-0 sm:size-6"
          weight="duotone"
        />
        <span className="text-muted-foreground flex-1 truncate text-lg sm:text-xl">
          {t("search_placeholder")}
        </span>
        <Skeleton className="h-5 w-10 rounded-sm max-sm:hidden" />
      </div>
    </div>
  );
};

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));

const isOpenShortcut = (event: KeyboardEvent): boolean => {
  if (event.defaultPrevented || event.altKey) return false;
  if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
    return !event.shiftKey;
  }

  return (
    event.key === "/" &&
    !event.metaKey &&
    !event.ctrlKey &&
    !isTypingTarget(event.target)
  );
};

/**
 * How the search trigger looks: `auto` is an icon button on phones and a
 * field from `md` up, `field` is always the field, `button` always the icon.
 */
export type HeaderSearchVariant = "auto" | "button" | "field";

const BUTTON_CLASS_NAMES: Record<HeaderSearchVariant, string | undefined> = {
  auto: "md:hidden",
  button: undefined,
  field: "hidden",
};

const FIELD_CLASS_NAMES: Record<HeaderSearchVariant, string> = {
  auto: "hidden w-48 md:flex lg:w-64",
  button: "hidden",
  field: "flex w-full",
};

export const HeaderSearch = ({
  className,
  firstSourceId,
  variant = "auto",
}: {
  /** Classes for the field, e.g. its width. */
  className?: string;
  firstSourceId?: string;
  variant?: HeaderSearchVariant;
}) => {
  const t = useTranslations("core.global");
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const prepareRef = React.useRef<null | Promise<void>>(null);
  const [PreparedDialog, setPreparedDialog] = React.useState<
    null | typeof HeaderSearchDialog
  >(null);
  const pendingHrefRef = React.useRef<null | string>(null);
  // The palette has no Base UI trigger, so it is told where focus goes back.
  const returnFocusRef = React.useRef<HTMLElement | null>(null);
  const rememberFocus = () => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
  };
  const [isApple, setIsApple] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect, react-you-might-not-need-an-effect/no-initialize-state
    setIsApple(/Mac|iPhone|iPad|iPod/.test(navigator.userAgent));
  }, []);

  const prepare = async () => {
    prepareRef.current ??= importHeaderSearchDialog()
      .then(async module => {
        await module.prepareHeaderSearch({ locale, queryClient });
        setPreparedDialog(() => module.HeaderSearchDialog);
      })
      .catch(() => {
        prepareRef.current = null;
      });

    await prepareRef.current;
  };

  const { changeOpen, close, dialogProps, mounted, open, toggleFromKeyboard } =
    useSearchDialog({ prepare });

  const onShortcut = React.useEffectEvent((event: KeyboardEvent) => {
    if (!isOpenShortcut(event)) return;

    event.preventDefault();
    if (!open) rememberFocus();
    toggleFromKeyboard(event.key === "/" ? true : !open);
  });

  React.useEffect(() => {
    window.addEventListener("keydown", onShortcut);

    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  const handlePrefetch = () => {
    void prepare();
  };

  const navigateOnClose = (href: string) => {
    pendingHrefRef.current = href;
    close();
  };

  const handleOpenChangeComplete = (isOpen: boolean) => {
    if (isOpen) return;

    const href = pendingHrefRef.current;
    pendingHrefRef.current = null;
    if (href) void router.navigate({ href });
  };

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        aria-label={t("search_dialog.open")}
        className={BUTTON_CLASS_NAMES[variant]}
        onClick={event => {
          returnFocusRef.current = event.currentTarget;
          changeOpen(true);
        }}
        onFocus={handlePrefetch}
        onPointerEnter={handlePrefetch}
        size="icon"
        variant="ghost"
      >
        <MagnifyingGlassIcon aria-hidden weight="duotone" />
      </Button>

      <InputGroup
        className={cn(
          "cursor-text select-none",
          FIELD_CLASS_NAMES[variant],
          className,
        )}
        onClick={event => {
          returnFocusRef.current =
            event.currentTarget.querySelector<HTMLElement>("button");
          changeOpen(true);
        }}
        onPointerEnter={handlePrefetch}
      >
        <button
          aria-haspopup="dialog"
          aria-keyshortcuts="Meta+K Control+K /"
          aria-label={t("search_dialog.open")}
          className="text-muted-foreground h-9 min-w-0 flex-1 cursor-text truncate bg-transparent py-1 ps-1.5 pe-1.5 text-start text-sm outline-none"
          data-slot="input-group-control"
          onFocus={handlePrefetch}
          type="button"
        >
          {t("search_placeholder")}
        </button>
        <InputGroupAddon>
          <MagnifyingGlassIcon aria-hidden weight="duotone" />
        </InputGroupAddon>

        {isApple !== undefined && (
          <InputGroupAddon align="inline-end" aria-hidden>
            <KbdGroup>
              <Kbd>{isApple ? "⌘" : "Ctrl"}</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </InputGroupAddon>
        )}
      </InputGroup>

      {mounted && PreparedDialog ? (
        React.createElement(PreparedDialog, {
          changeOpen,
          dialogProps,
          fallback: <HeaderSearchSkeleton />,
          finalFocus: () => returnFocusRef.current ?? true,
          firstSourceId,
          onNavigate: navigateOnClose,
          onOpenChangeComplete: handleOpenChangeComplete,
          open,
        })
      ) : open ? (
        <PendingDialog
          className="top-4 bottom-auto w-[calc(100%-3rem)] overflow-visible bg-transparent sm:top-24 sm:max-w-2xl"
          label={t("search_dialog.title")}
          onDismiss={close}
        >
          <HeaderSearchSkeleton />
        </PendingDialog>
      ) : null}
    </>
  );
};
