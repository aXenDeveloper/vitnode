import type { CookieConsentText } from "@vitnode/api/lib/cookie-consent";

/**
 * The text of `value` in `locale`, else in `defaultLocale`, else the first
 * saved; `undefined` when none. A plain string applies to every language.
 */
export const cookieConsentTextIn = (
  value: CookieConsentText | string | undefined,
  locale: string,
  defaultLocale: string,
): string | undefined => {
  if (typeof value === "string") return value || undefined;
  if (!value?.length) return undefined;

  return (
    value.find(item => item.languageCode === locale)?.value ??
    value.find(item => item.languageCode === defaultLocale)?.value ??
    value[0]?.value
  );
};
