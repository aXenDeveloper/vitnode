import { CookieIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { openCookieSettings } from "@/lib/cookie-consent/store";

/** Props of {@link CookieSettingsButton}. */
export interface CookieSettingsButtonProps {
  className?: string;
  /** Show the cookie icon before the label. Off for text links in a footer. */
  withIcon?: boolean;
}

/**
 * Opens the cookie preferences dialog, for guests and members alike: the
 * persistent "Cookie settings" entry for a footer or a settings screen.
 * Rendered as a button styled like a link, so it works without navigation
 * and with the keyboard. Needs the `core.legal` messages (`LegalLinks`
 * loads them). Universal.
 *
 * @example
 * ```tsx
 * <nav aria-label="Legal"><LegalLinks /><CookieSettingsButton /></nav>
 * ```
 */
export const CookieSettingsButton = ({
  className,
  withIcon = false,
}: CookieSettingsButtonProps) => {
  const t = useTranslations("core.legal");

  return (
    <button
      className={cn(
        "inline-flex min-h-8 cursor-pointer items-center gap-1.5 text-start underline-offset-4 hover:underline pointer-coarse:min-h-11",
        className,
      )}
      data-slot="cookie-settings-button"
      onClick={openCookieSettings}
      type="button"
    >
      {withIcon ? (
        <CookieIcon aria-hidden className="size-4" weight="duotone" />
      ) : null}
      {t("cookie_settings")}
    </button>
  );
};
