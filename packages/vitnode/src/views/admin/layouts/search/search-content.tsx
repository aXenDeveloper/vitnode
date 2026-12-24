import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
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
import {
  InputGroup,
  InputGroupAddon,
} from "@/components/ui/input-group-layout";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { useSearchDialog } from "@/tanstack/search/use-search-dialog";

import type { AdminSearchNavItem } from "./flatten-nav";
import type {
  SearchAdminDialogContent,
  SearchAdminDialogContentProps,
} from "./search-dialog-content";

const importSearchAdminDialog = async () =>
  await import("./search-dialog-content");

const SearchAdminDialogSkeleton = () => {
  const t = useTranslations("admin.global");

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
          {t("search.placeholder")}
        </span>
        <Skeleton className="h-5 w-10 rounded-sm max-sm:hidden" />
      </div>
    </div>
  );
};

/**
 * The AdminCP header search: a field that morphs into the command palette
 * (⌘K / Ctrl+K), lazy-loading the palette and the other languages' strings on
 * first hover, focus or shortcut.
 */
export const SearchAdminContent = ({
  items,
  onNavigate,
  prepareIndex,
  searchUsers,
}: {
  items: AdminSearchNavItem[];
  onNavigate: (href: string) => void;
  /** Warms whatever the index needs before opening, e.g. other languages. */
  prepareIndex?: () => Promise<void>;
  /** See {@link SearchAdminDialogContentProps.searchUsers}. */
  searchUsers?: SearchAdminDialogContentProps["searchUsers"];
}) => {
  const t = useTranslations("admin.global");
  const tCore = useTranslations("core.global");

  const prepareRef = React.useRef<null | Promise<void>>(null);
  const [PreparedContent, setPreparedContent] = React.useState<
    null | typeof SearchAdminDialogContent
  >(null);
  const pendingHrefRef = React.useRef<null | string>(null);
  const [isApple, setIsApple] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect, react-you-might-not-need-an-effect/no-initialize-state
    setIsApple(/Mac|iPhone|iPad|iPod/.test(navigator.userAgent));
  }, []);

  const prepare = async () => {
    prepareRef.current ??= Promise.all([
      importSearchAdminDialog(),
      prepareIndex?.(),
    ])
      .then(([module]) => {
        setPreparedContent(() => module.SearchAdminDialogContent);
      })
      .catch(() => {
        prepareRef.current = null;
      });

    await prepareRef.current;
  };

  const { changeOpen, close, dialogProps, mounted, open, toggleFromKeyboard } =
    useSearchDialog({ prepare });

  const onShortcut = React.useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "k" || (!event.metaKey && !event.ctrlKey)) return;
    if (event.altKey || event.shiftKey || event.defaultPrevented) return;

    event.preventDefault();
    toggleFromKeyboard(!open);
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

    if (href) {
      onNavigate(href);
    }
  };

  return (
    <>
      <Button
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        aria-label={t("search.title")}
        className="cursor-text sm:hidden"
        onClick={() => changeOpen(true)}
        onFocus={handlePrefetch}
        onPointerEnter={handlePrefetch}
        size="icon-sm"
        variant="ghost"
      >
        <MagnifyingGlassIcon aria-hidden weight="duotone" />
      </Button>

      <InputGroup
        className="hidden w-42 cursor-text select-none sm:flex xl:w-64"
        onClick={() => changeOpen(true)}
        onPointerEnter={handlePrefetch}
      >
        <button
          aria-haspopup="dialog"
          aria-keyshortcuts="Meta+K Control+K"
          aria-label={t("search.title")}
          className="text-muted-foreground h-9 min-w-0 flex-1 cursor-text truncate bg-transparent py-1 ps-1.5 pe-1.5 text-start text-base outline-none md:text-sm"
          data-slot="input-group-control"
          onFocus={handlePrefetch}
          type="button"
        >
          {tCore("search_placeholder")}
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

      {mounted && (
        <Dialog
          onOpenChange={changeOpen}
          onOpenChangeComplete={handleOpenChangeComplete}
          open={open}
        >
          <DialogContent {...dialogProps} showCloseButton={false}>
            <DialogHeader className="sr-only">
              <DialogTitle>{t("search.title")}</DialogTitle>
              <DialogDescription>{t("search.desc")}</DialogDescription>
            </DialogHeader>
            {PreparedContent ? (
              React.createElement(PreparedContent, {
                items,
                onNavigate: navigateOnClose,
                open,
                searchUsers,
              })
            ) : (
              <SearchAdminDialogSkeleton />
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
