import type { ProfileFieldCategory } from "@vitnode/api/lib/profile-fields/contract";
import type { ReactElement } from "react";

import { useLocale, useTranslations } from "use-intl";

import { resolveProfileFieldText } from "./profile-fields-query";

/** Group only the fields the viewer can see, in category order. */
export const ProfileFieldGroups = <
  T extends { category?: ProfileFieldCategory },
>({
  fields,
  children,
}: {
  children: (fields: T[]) => ReactElement;
  fields: T[];
}) => {
  const locale = useLocale();
  const t = useTranslations("core.profile_fields");
  const groups = Map.groupBy(fields, field => field.category?.id);
  if (groups.size === 1 && groups.has(undefined)) return children(fields);
  return [...groups.values()]
    .sort(
      (a, b) => (a[0].category?.position ?? 0) - (b[0].category?.position ?? 0),
    )
    .map(items => {
      const category = items[0].category;
      const label = category
        ? resolveProfileFieldText(category.label, locale)
        : t("other_details");
      return (
        <section
          aria-label={label}
          className="flex min-w-0 flex-col gap-3"
          key={category?.id ?? "other"}
        >
          <h4 className="text-sm font-semibold text-balance wrap-anywhere">
            {label}
          </h4>
          {children(items)}
        </section>
      );
    });
};
