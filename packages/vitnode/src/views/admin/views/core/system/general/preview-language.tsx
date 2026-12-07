import React from "react";
import { useLocale } from "use-intl";

import { useLanguages } from "@/components/languages-provider";

/**
 * The language the General screen is editing: shared by its translated text
 * fields and the previews, so switching one field to Polish shows every
 * translated field and every preview in Polish.
 */
export const GeneralLanguageContext = React.createContext<null | {
  language: string;
  setLanguage: (code: string) => void;
}>(null);

/** Starts in the UI language, or the first enabled one when it has none. */
export const GeneralLanguageProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const languages = useLanguages();
  const locale = useLocale();
  const [language, setLanguage] = React.useState(() =>
    languages.some(item => item.code === locale)
      ? locale
      : (languages[0]?.code ?? locale),
  );
  const value = React.useMemo(() => ({ language, setLanguage }), [language]);

  return (
    <GeneralLanguageContext value={value}>{children}</GeneralLanguageContext>
  );
};

/** The language being edited; the UI language outside a provider. */
export const useGeneralLanguage = () => {
  const context = React.use(GeneralLanguageContext);
  const locale = useLocale();

  return context ?? { language: locale, setLanguage: () => {} };
};
