import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { SearchIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";

import type { HeaderSearchContent } from "./header-search-content";

import { useLocale } from "../i18n/locale";
import { useSearchMorph } from "./morph";

const importHeaderSearchContent = async () =>
  await import("./header-search-content");

const HeaderSearchSkeleton = () => {
  const t = useTranslations("core.global");

  return (
    <div
      aria-busy
      className="bg-muted ring-border rounded-xl p-1 shadow-2xl ring-1"
    >
      <div className="bg-popover ring-border flex h-14 items-center gap-3 rounded-lg px-4 ring-1 sm:h-16 sm:px-5">
        <SearchIcon
          aria-hidden
          className="text-muted-foreground size-5 shrink-0 sm:size-6"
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

export const HeaderSearch = ({ firstSourceId }: { firstSourceId?: string }) => {
  const t = useTranslations("core.global");
  const router = useRouter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const prepareRef = React.useRef<null | Promise<void>>(null);
  const [PreparedContent, setPreparedContent] = React.useState<
    null | typeof HeaderSearchContent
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
    prepareRef.current ??= importHeaderSearchContent()
      .then(async module => {
        await module.prepareHeaderSearch({ locale, queryClient });
        setPreparedContent(() => module.HeaderSearchContent);
      })
      .catch(() => {
        prepareRef.current = null;
      });

    await prepareRef.current;
  };

  const {
    changeOpen,
    close,
    dialogProps,
    open,
    toggleFromKeyboard,
    triggerStyle,
  } = useSearchMorph({ prepare });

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
        className={cn("md:hidden", open && "opacity-0")}
        onClick={event => {
          returnFocusRef.current = event.currentTarget;
          changeOpen(true);
        }}
        onFocus={handlePrefetch}
        onPointerEnter={handlePrefetch}
        size="icon"
        style={triggerStyle}
        variant="ghost"
      >
        <SearchIcon />
      </Button>

      <InputGroup
        className={cn(
          "hidden w-48 cursor-text select-none md:flex lg:w-64",
          open && "opacity-0",
        )}
        onClick={event => {
          returnFocusRef.current =
            event.currentTarget.querySelector<HTMLElement>("button");
          changeOpen(true);
        }}
        onPointerEnter={handlePrefetch}
        style={triggerStyle}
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
          <SearchIcon />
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

      <Dialog
        onOpenChange={changeOpen}
        onOpenChangeComplete={handleOpenChangeComplete}
        open={open}
      >
        <DialogContent
          {...dialogProps}
          finalFocus={() => returnFocusRef.current ?? true}
          showCloseButton={false}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{t("search_dialog.title")}</DialogTitle>
            <DialogDescription>{t("search_dialog.desc")}</DialogDescription>
          </DialogHeader>
          <React.Suspense fallback={<HeaderSearchSkeleton />}>
            {PreparedContent ? (
              React.createElement(PreparedContent, {
                firstSourceId,
                onNavigate: navigateOnClose,
                open,
              })
            ) : (
              <HeaderSearchSkeleton />
            )}
          </React.Suspense>
        </DialogContent>
      </Dialog>
    </>
  );
};
