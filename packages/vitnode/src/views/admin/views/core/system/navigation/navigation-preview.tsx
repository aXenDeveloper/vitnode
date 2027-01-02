import {
  DeviceMobileIcon,
  EyeIcon,
  MonitorIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { SiteNavigationModel } from "@/tanstack/site-navigation/resolve";

import { MultiLangSelect } from "@/components/form/fields/multi-lang";
import { useLanguages } from "@/components/languages-provider";
import { useLogo } from "@/components/logo-context";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { withAppFeatureLinks } from "@/lib/app-features";
import {
  headerNavTranslator,
  navigationIntlQueryOptions,
} from "@/tanstack/layout/navigation-messages";
import {
  configNavigationModel,
  publishedNavigationModel,
} from "@/tanstack/site-navigation/resolve";
import { HeaderNavMenu } from "@/views/layouts/theme/header/header-nav-menu";
import {
  MobileNavMenuButton,
  MobileNavTabs,
} from "@/views/layouts/theme/header/mobile-nav/mobile-nav-bar";
import { MobileNavLinks } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-links";
import { navigationOutsideBottomBar } from "@/views/layouts/theme/header/mobile-nav/mobile-nav-model";
import { NavPreviewContext } from "@/views/layouts/theme/header/nav-preview-context";
import { getVitNodeConfig } from "@/vitnode.config";

import type { NavigationDraft } from "./navigation-model";

import { useGeneralLanguage } from "../general/preview-language";
import { useNavItemCatalog } from "./navigation-items";
import { documentOfDraft } from "./navigation-model";

type DisplayModel = Omit<SiteNavigationModel, "origin">;

const NO_MESSAGES = {};

/**
 * The configured model with the draft's row ids: the draft of an inheriting
 * screen is the copy of the configured menus, row for row, so each preview
 * link can be lit by the id of the row that edits it.
 */
const withDraftIds = (
  model: DisplayModel,
  draft: NavigationDraft,
): DisplayModel => ({
  bottomBar: model.bottomBar.map((item, index) => ({
    ...item,
    id: draft.mobileBottomBar[index]?.id ?? item.id,
  })),
  header: model.header.map((item, index) => {
    const row = draft.header[index];

    return {
      ...item,
      id: row?.id ?? item.id,
      items: item.items?.map((child, childIndex) => ({
        ...child,
        id: row?.items[childIndex]?.id ?? child.id,
      })),
    };
  }),
});

/**
 * The menus the draft publishes, as the public header models them: the
 * published display model for an override, the configured menus (labels and
 * icons straight from config) while it inherits.
 */
const useDraftModel = (
  draft: NavigationDraft,
  language: string,
): DisplayModel => {
  const config = getVitNodeConfig();
  const { data } = useQuery({
    ...navigationIntlQueryOptions(language),
    enabled: draft.mode === "inherit",
    placeholderData: keepPreviousData,
  });
  const messages = data?.messages ?? NO_MESSAGES;
  const { resolver } = useNavItemCatalog();

  const model = React.useMemo(() => {
    const document = documentOfDraft(draft);
    if (document === null) {
      return configNavigationModel(
        withAppFeatureLinks(config.navigation),
        headerNavTranslator(language, messages),
        resolver,
      );
    }

    return publishedNavigationModel(
      { mode: "override", revision: 0, ...document },
      { defaultLocale: config.i18n.defaultLocale, locale: language },
      resolver,
    );
  }, [config, draft, language, messages, resolver]);

  return React.useMemo(
    () => (draft.mode === "inherit" ? withDraftIds(model, draft) : model),
    [draft, model],
  );
};

const PreviewDevice = ({
  children,
  icon: Icon,
  title,
}: {
  children: React.ReactNode;
  icon: typeof MonitorIcon;
  title: string;
}) => (
  <figure className="flex min-w-0 flex-col gap-2">
    <figcaption className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
      <Icon aria-hidden="true" className="size-4" weight="duotone" />
      {title}
    </figcaption>
    {children}
  </figure>
);

const NoLinks = () => {
  const t = useTranslations("admin.system.navigation.preview");

  return (
    <p className="text-muted-foreground text-sm leading-relaxed">
      {t("no_links")}
    </p>
  );
};

const DesktopPreview = ({ header }: Pick<DisplayModel, "header">) => {
  const t = useTranslations("core.global");
  const logo = useLogo();

  return (
    <div className="bg-card text-card-foreground flex min-h-16 min-w-0 items-center gap-2 overflow-hidden rounded-lg border px-2 @md/nav-preview:gap-4 @md/nav-preview:px-4">
      <span className="flex h-8 max-w-1/3 shrink-0 items-center overflow-hidden text-sm font-semibold @md/nav-preview:max-w-1/2 [&>svg]:max-w-full">
        {logo ?? getVitNodeConfig().metadata.title}
      </span>
      {header.length > 0 ? (
        <HeaderNavMenu
          className="flex"
          moreLabel={t("more_navigation")}
          navigation={header}
        />
      ) : (
        <NoLinks />
      )}
    </div>
  );
};

/**
 * The phone: the bottom bar with its Menu tab. Menu opens the header links
 * that are not shortcuts in a panel floating under the bar, so opening it
 * never moves the page. With no shortcuts, the header links as the account
 * menu lists them.
 */
const MobilePreview = ({
  bottomBar,
  header,
  scope,
}: DisplayModel & {
  /** The preview's `data-navigation-preview`, so lit links glow in the panel too. */
  scope: string;
}) => {
  const t = useTranslations("admin.system.navigation.preview");
  const [open, setOpen] = React.useState(false);
  const barRef = React.useRef<HTMLDivElement>(null);
  const menuTabRef = React.useRef<HTMLSpanElement>(null);
  const menuNavigation = navigationOutsideBottomBar(header, bottomBar);

  if (bottomBar.length === 0) {
    return (
      <div className="bg-card text-card-foreground flex flex-col gap-2 rounded-lg border p-2">
        <p className="text-muted-foreground px-3 pt-1 text-xs font-medium">
          {t("account_menu")}
        </p>
        {header.length > 0 ? (
          <MobileNavLinks navigation={header} onNavigate={() => {}} />
        ) : (
          <div className="px-3 pb-2">
            <NoLinks />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full min-w-0" ref={barRef}>
      <nav aria-label={t("mobile")}>
        <MobileNavTabs
          items={bottomBar}
          menuTab={
            // As on the site: Menu only when it has links to open.
            menuNavigation.length > 0 ? (
              <span className="contents" ref={menuTabRef}>
                <MobileNavMenuButton
                  isCurrent={false}
                  onOpen={() => {
                    setOpen(current => !current);
                  }}
                  open={open}
                />
              </span>
            ) : null
          }
        />
      </nav>
      <Popover
        onOpenChange={(next, details) => {
          // A press on Menu itself toggles through its own click instead.
          const target = details.event?.target;
          if (
            !next &&
            target instanceof Node &&
            menuTabRef.current?.contains(target)
          ) {
            return;
          }
          setOpen(next);
        }}
        open={open}
      >
        <PopoverContent
          align="end"
          anchor={barRef}
          className="bg-popover max-h-[min(28rem,var(--available-height))] w-(--anchor-width) gap-2 overflow-y-auto overscroll-contain p-2"
          data-navigation-preview={scope}
          finalFocus={() =>
            menuTabRef.current?.querySelector<HTMLElement>("button") ?? null
          }
          side="bottom"
        >
          <p className="text-muted-foreground px-3 pt-1 text-xs font-medium">
            {t("menu_panel")}
          </p>
          <MobileNavLinks navigation={menuNavigation} onNavigate={() => {}} />
        </PopoverContent>
      </Popover>
    </div>
  );
};

/**
 * Both menus of the unsaved draft as visitors will see them, in the screen's
 * preview language: the desktop header and the phone's bottom bar with its
 * Menu tab. The link of the row `lit` (hovered or selected in the editor) is
 * ringed and every other link dims. Built from the same display models and
 * components as the public header; links inside never navigate.
 */
export const NavigationPreview = ({
  draft,
  lit,
}: {
  draft: NavigationDraft;
  lit: null | string;
}) => {
  const t = useTranslations("admin.system.navigation.preview");
  const languages = useLanguages();
  const { language, setLanguage } = useGeneralLanguage();
  const model = useDraftModel(draft, language);
  const scope = React.useId().replaceAll(/[^\w-]/g, "");
  // Row ids are `[\w-]` (the contract's pattern); anything else can't match.
  const litId = lit?.replaceAll(/[^\w-]/g, "");

  return (
    <NavPreviewContext value>
      <Card
        render={<section aria-label={t("title")} />}
        className="@container/nav-preview"
        data-navigation-preview={scope}
      >
        {litId ? (
          <style>{`[data-navigation-preview="${scope}"] [data-nav-id]{opacity:.45;transition:opacity 150ms ease-out}
[data-navigation-preview="${scope}"] [data-nav-id="${litId}"]{opacity:1;outline:2px solid var(--primary);outline-offset:-2px;border-radius:var(--radius-md)}
@media (prefers-reduced-motion:reduce){[data-navigation-preview="${scope}"] [data-nav-id]{transition:none}}`}</style>
        ) : null}
        <CardHeader>
          <CardIcon>
            <EyeIcon aria-hidden="true" weight="duotone" />
          </CardIcon>
          <CardTitle render={<h2 />}>{t("title")}</CardTitle>
          {languages.length > 1 ? (
            <CardAction>
              <span className="text-muted-foreground sr-only text-sm @sm/card-header:not-sr-only">
                {t("language")}
              </span>
              <MultiLangSelect
                languages={languages}
                onSelect={setLanguage}
                selected={language}
              />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="grid items-start gap-4 @4xl/nav-preview:grid-cols-[minmax(0,1fr)_20rem]">
          <PreviewDevice icon={MonitorIcon} title={t("desktop")}>
            <DesktopPreview header={model.header} />
          </PreviewDevice>
          <PreviewDevice icon={DeviceMobileIcon} title={t("mobile")}>
            <MobilePreview
              bottomBar={model.bottomBar}
              header={model.header}
              scope={scope}
            />
          </PreviewDevice>
        </CardContent>
      </Card>
    </NavPreviewContext>
  );
};
