import type {
  BulkMailAudience,
  BulkMailKind,
} from "@vitnode/api/lib/bulk-mail/const";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { useDebounce } from "use-debounce";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { useLanguages } from "@/components/languages-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { OPERATIONAL_STALE_TIME } from "@/lib/query-freshness";
import { useAdminIdentity } from "@/tanstack/admin/identity";

import { countAdminBulkMailAudience } from "./bulk-mail-mutations";
import { adminBulkMailQueryRoot } from "./bulk-mail-query";

const AUDIENCE_DEBOUNCE_MS = 400;

/** A checkbox per enabled language; nothing ticked means every language. */
export const BulkMailLanguagesField = ({
  description,
  field,
  label,
}: ItemAutoFormComponentProps) => {
  const tGlobal = useTranslations("core.global");
  const languages = useLanguages();
  const selected: string[] = Array.isArray(field.value)
    ? (field.value as string[])
    : [];

  return (
    <fieldset className="flex flex-col gap-2">
      {label ? (
        <legend className="flex items-center gap-2 text-sm font-medium">
          {label}
          <span className="text-muted-foreground text-xs">
            {tGlobal("optional")}
          </span>
        </legend>
      ) : null}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {languages.map(language => {
          const id = `${field.name}-${language.code}`;

          return (
            <div className="flex items-center gap-2" key={language.code}>
              <Checkbox
                checked={selected.includes(language.code)}
                id={id}
                onCheckedChange={checked => {
                  field.onChange(
                    checked
                      ? [...selected, language.code]
                      : selected.filter(code => code !== language.code),
                  );
                }}
              />
              <Label className="text-sm" htmlFor={id}>
                {language.name}
              </Label>
            </div>
          );
        })}
      </div>
      {description ? <AutoFormDesc>{description}</AutoFormDesc> : null}
    </fieldset>
  );
};

/** How many members an audience reaches, re-read as it changes (debounced). */
export const useBulkMailAudienceCount = ({
  audience,
  kind,
}: {
  audience: BulkMailAudience;
  kind: BulkMailKind;
}) => {
  const adminUserId = useAdminIdentity();
  const [debounced] = useDebounce({ audience, kind }, AUDIENCE_DEBOUNCE_MS, {
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });

  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: async () => await countAdminBulkMailAudience(debounced),
    queryKey: [
      ...adminBulkMailQueryRoot(adminUserId),
      "audience-count",
      debounced,
    ],
    staleTime: OPERATIONAL_STALE_TIME,
  });
};

/** "1,284 members will receive this", live as the audience changes. */
export const BulkMailAudienceCount = ({
  kind,
  query,
}: {
  kind: BulkMailKind;
  query: ReturnType<typeof useBulkMailAudienceCount>;
}) => {
  const t = useTranslations("admin.bulk_mail.audience");

  return (
    <div
      aria-busy={query.isFetching}
      aria-live="polite"
      className="bg-muted/40 flex items-center gap-3 rounded-lg border p-4"
    >
      <UsersThreeIcon
        aria-hidden="true"
        className="text-muted-foreground size-5 shrink-0"
      />
      <div className="flex min-w-0 flex-col gap-1">
        {query.isPending ? (
          <Skeleton className="h-5 w-48" />
        ) : query.isError && query.data === undefined ? (
          <p className="text-destructive text-sm" role="alert">
            {t("count_error")}
          </p>
        ) : (
          <p className="text-sm font-medium tabular-nums">
            {t("count", { count: query.data })}
          </p>
        )}
        <p className="text-muted-foreground text-xs leading-relaxed">
          {kind === "newsletter" ? t("rules_newsletter") : t("rules_notice")}
        </p>
      </div>
    </div>
  );
};
