import type React from "react";

import type { SettingsNavKey } from "./settings-nav";

/** The heading of the selected settings page. */
export const SettingsPageHeading = ({
  description,
  page,
  title,
}: {
  description?: React.ReactNode;
  page: SettingsNavKey;
  title: React.ReactNode;
}) => {
  return (
    <header className="flex flex-col gap-1">
      <h1
        className="text-foreground text-2xl font-semibold tracking-tight text-balance"
        id={`settings-page-${page}`}
      >
        {title}
      </h1>
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      ) : null}
    </header>
  );
};
