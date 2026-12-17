import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import type { NavItemActionStatus, NavItemPanelProps } from "@/lib/nav-items";

import { defineNavItem } from "@/lib/nav-items";

import { useLocale } from "../i18n/locale";

const importContent = async () => await import("./header-search-content");

type HeaderSearchModule = Awaited<ReturnType<typeof importContent>>;

// One preparation per language: the search module and its labels.
const preparing = new Map<string, Promise<HeaderSearchModule>>();
// Read synchronously once ready: `React.use` suspends once even on a settled
// promise it hasn't seen, and that delay is enough to lose the tap.
const prepared = new Map<string, HeaderSearchModule>();

// Not `async`: `React.use` needs the same promise on every call.
// oxlint-disable-next-line typescript/promise-function-async
const prepareSearch = ({
  locale,
  queryClient,
}: {
  locale: string;
  queryClient: QueryClient;
}): Promise<HeaderSearchModule> => {
  let promise = preparing.get(locale);
  if (!promise) {
    promise = importContent().then(async module => {
      await module.prepareHeaderSearch({ locale, queryClient });
      prepared.set(locale, module);

      return module;
    });
    // A failed chunk load may succeed on the next try.
    promise.catch(() => preparing.delete(locale));
    preparing.set(locale, promise);
  }

  return promise;
};

/**
 * The search source the bottom bar's search lists first, as the header's
 * search does: set by `Header` from its `firstSearchSourceId`.
 */
export const SearchFirstSourceContext = React.createContext<string | undefined>(
  undefined,
);

/** Warms the panel so the bar's tap opens it with the field focused. */
const usePrepareSearch = () => {
  const queryClient = useQueryClient();
  const locale = useLocale();

  return React.useCallback(() => {
    prepareSearch({ locale, queryClient }).catch(() => {});
  }, [locale, queryClient]);
};

/**
 * The search panel: the header's search (field, suggestions, recent and
 * popular searches), in the drawer the bottom bar opens. Loads with the
 * panel unless the bar prepared it, then follows a picked result once the
 * drawer has closed.
 */
const SearchNavPanel = ({ close, Title }: NavItemPanelProps) => {
  const t = useTranslations("core.global.nav_items");
  const queryClient = useQueryClient();
  const router = useRouter();
  const locale = useLocale();
  const firstSourceId = React.use(SearchFirstSourceContext);
  const { HeaderSearchContent } =
    prepared.get(locale) ?? React.use(prepareSearch({ locale, queryClient }));

  return (
    // The results scroll inside what the drawer (90% of the screen the
    // keyboard leaves) has room for below the handle, field and recent row.
    <div className="flex flex-col gap-1 p-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] [--search-results-max-height:calc(var(--visual-viewport-height,100dvh)*0.9-12rem)]">
      <Title className="sr-only">{t("search")}</Title>
      <HeaderSearchContent
        firstSourceId={firstSourceId}
        onNavigate={href => {
          close();
          void router.navigate({ href });
        }}
        open
      />
    </div>
  );
};

const SHOWN: NavItemActionStatus = {};

/**
 * Core's search action: opens the site search in a drawer from the mobile
 * bottom bar, the same search the header opens with ⌘K. Shown to everyone.
 * Where actions cannot go (the header menu), add the `/search` page as a
 * custom link instead.
 */
export const searchNavItem = defineNavItem({
  action: {
    panel: SearchNavPanel,
    usePrepare: usePrepareSearch,
    useStatus: () => SHOWN,
  },
  description: "core.global.nav_items.search_desc",
  icon: SearchIcon,
  id: "search",
  title: "core.global.nav_items.search",
});
