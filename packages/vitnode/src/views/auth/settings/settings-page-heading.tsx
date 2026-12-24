import React from "react";

import type { SettingsNavKey } from "./settings-nav";

export const InlineSettingsPage = React.createContext(false);

// Anchor to the title when a preceding page adds a divider above it.
export const settingsHeadingTop = (page: Element) =>
  (page.querySelector('[id^="settings-page-"]') ?? page).getBoundingClientRect()
    .top;

/** Only the first page owns the document heading. */
export const SettingsPageHeading = ({
  description,
  page,
  title,
}: {
  description?: React.ReactNode;
  page: SettingsNavKey;
  title: React.ReactNode;
}) => {
  const inline = React.use(InlineSettingsPage);
  const Heading = inline ? "h2" : "h1";
  return (
    <header className="flex flex-col gap-1">
      <Heading
        className="text-foreground text-2xl font-semibold tracking-tight text-balance"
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
