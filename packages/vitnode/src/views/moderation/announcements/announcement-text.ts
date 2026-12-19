import type { MultiLangValue } from "@vitnode/api/lib/helpers/lang-value";

/** The value for `locale`, else the first filled one - for staff screens, which show any language rather than nothing. */
export const pickAnnouncementText = (
  value: MultiLangValue,
  locale: string,
): string =>
  (
    value.find(item => item.languageCode === locale && item.value.trim())
      ?.value ??
    value.find(item => item.value.trim())?.value ??
    ""
  ).trim();
