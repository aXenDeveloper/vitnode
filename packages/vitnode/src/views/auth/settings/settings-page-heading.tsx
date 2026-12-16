import React from "react";
import { useTranslations } from "use-intl";

import type { SettingsNavKey } from "./settings-nav";

export const InlineSettingsPage = React.createContext(false);

// The first heading loses its Settings label and gains a divider when a
// preceding page mounts. Anchor to the title, whose text stays in place.
export const settingsHeadingTop = (page: Element) =>
  (page.querySelector('[id^="settings-page-"]') ?? page).getBoundingClientRect()
    .top;

/** Only the first page owns the document heading and the Settings eyebrow. */
export const SettingsPageHeading = ({
  description,
  page,
  title,
}: {
  description?: React.ReactNode;
  page: SettingsNavKey;
  title: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.settings");
  const inline = React.use(InlineSettingsPage);
  const Heading = inline ? "h2" : "h1";
  return (
    <header className="flex flex-col gap-1">
      {!inline && (
        <span className="text-muted-foreground hidden text-sm font-medium md:inline">
          {t("title")}
        </span>
      )}
      <Heading
        className="text-foreground text-xl font-semibold text-balance"
        id={`settings-page-${page}`}
      >
        {title}
      </Heading>
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      ) : null}
    </header>
  );
};
