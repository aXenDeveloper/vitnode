import { useLanguages } from "@/components/languages-provider";
import { LanguageSwitcherMenu } from "@/components/switchers/langs/language-switcher-menu";

import { useLocale } from "../i18n/locale";
import { useSwitchLocale } from "../i18n/switch-locale";

export const LanguageSwitcher = () => {
  const languages = useLanguages();
  const locale = useLocale();
  const switchLocale = useSwitchLocale();

  if (languages.length <= 1) return null;

  return (
    <LanguageSwitcherMenu
      currentLocale={locale}
      // `useSwitchLocale` refuses a code the app was not configured with.
      onSelect={switchLocale}
      options={languages}
    />
  );
};
