export interface MultiLangValueItem<TValue = string> {
  languageCode: string;
  value: TValue;
}

export type MultiLangValue<TValue = string> = MultiLangValueItem<TValue>[];

export const getLangValue = (
  value: MultiLangValue | string | undefined,
  languageCode: string,
): string => {
  if (typeof value === "string") {
    return value;
  }

  return (
    (Array.isArray(value) ? value : []).find(
      item => item.languageCode === languageCode,
    )?.value ?? ""
  );
};

export const findLangValue = <TValue>(
  value: MultiLangValue<TValue> | undefined,
  languageCode: string,
): TValue | undefined =>
  (Array.isArray(value) ? value : []).find(
    item => item.languageCode === languageCode,
  )?.value;

export const hasText = (text: string): boolean => text.trim() !== "";

export const pickLangCodeWhere = ({
  defaultLanguage,
  isFilledIn,
  languageCodes,
  locale,
}: {
  defaultLanguage?: null | string;
  isFilledIn: (languageCode: string) => boolean;
  languageCodes: readonly string[];
  locale: string;
}): string => {
  const known = new Set(languageCodes);
  const current = known.has(locale) ? locale : (languageCodes[0] ?? locale);

  return (
    [current, defaultLanguage, ...languageCodes]
      .filter(
        (code): code is string => typeof code === "string" && known.has(code),
      )
      .find(isFilledIn) ?? current
  );
};

export const pickLangCode = ({
  defaultLanguage,
  isFilled = hasText,
  languageCodes,
  locale,
  value,
}: {
  defaultLanguage?: null | string;
  isFilled?: (text: string) => boolean;
  languageCodes: readonly string[];
  locale: string;
  value: MultiLangValue | string | undefined;
}): string =>
  pickLangCodeWhere({
    defaultLanguage,
    isFilledIn: code => isFilled(getLangValue(value, code)),
    languageCodes,
    locale,
  });

export const resolveLangValue = (
  value: MultiLangValue | string | undefined,
  {
    defaultLanguage,
    locale,
  }: { defaultLanguage?: null | string; locale: string },
): string => {
  if (typeof value === "string") return value;
  if (!Array.isArray(value) || !value.length) return "";

  return getLangValue(
    value,
    pickLangCode({
      defaultLanguage,
      languageCodes: [locale, ...value.map(item => item.languageCode)],
      locale,
      value,
    }),
  );
};

export const upsertLangValue = <TValue = string>(
  value: MultiLangValue<TValue> | undefined,
  languageCode: string,
  newValue: TValue,
): MultiLangValue<TValue> => {
  const current = Array.isArray(value) ? value : [];

  if (current.some(item => item.languageCode === languageCode)) {
    return current.map(item =>
      item.languageCode === languageCode ? { ...item, value: newValue } : item,
    );
  }

  return [...current, { languageCode, value: newValue }];
};
