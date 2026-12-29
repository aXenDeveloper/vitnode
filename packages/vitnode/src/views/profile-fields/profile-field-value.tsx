import type { ProfileFieldDisplay } from "@vitnode/api/lib/profile-fields/projection";

import { useFormatter, useLocale, useTranslations } from "use-intl";

import { resolveProfileFieldText } from "./profile-fields-query";

const DAY_OPTIONS = { dateStyle: "long", timeZone: "UTC" } as const;

/**
 * One custom answer, formatted for reading: a link for a URL, a date without
 * time-zone shifts, Yes / No for a checkbox and translated choice names.
 */
export const ProfileFieldValue = ({
  field,
}: {
  field: Pick<ProfileFieldDisplay, "choices" | "type" | "value">;
}) => {
  const t = useTranslations("core.profile_fields");
  const locale = useLocale();
  const format = useFormatter();
  const { type, value } = field;

  if (type === "url" && typeof value === "string") {
    const url = new URL(value);

    return (
      <a
        className="text-foreground font-medium wrap-anywhere underline-offset-4 hover:underline"
        href={url.href}
        rel="nofollow ugc noopener noreferrer"
        target="_blank"
      >
        {url.host + (url.pathname === "/" ? "" : url.pathname)}
      </a>
    );
  }
  if (type === "date" && typeof value === "string") {
    return (
      <time dateTime={value}>
        {format.dateTime(new Date(`${value}T00:00:00.000Z`), DAY_OPTIONS)}
      </time>
    );
  }
  if (type === "checkbox") return <>{value === true ? t("yes") : t("no")}</>;
  if (type === "integer" && typeof value === "number") {
    return <span className="tabular-nums">{format.number(value)}</span>;
  }
  if (type === "select" || type === "multiselect") {
    const ids = Array.isArray(value) ? value : [String(value)];

    return (
      <>
        {format.list(
          ids.map(
            id =>
              resolveProfileFieldText(
                field.choices.find(choice => choice.id === id)?.label ?? [],
                locale,
              ) || id,
          ),
          { type: "conjunction" },
        )}
      </>
    );
  }

  return (
    <span className="wrap-anywhere whitespace-pre-line">{String(value)}</span>
  );
};
