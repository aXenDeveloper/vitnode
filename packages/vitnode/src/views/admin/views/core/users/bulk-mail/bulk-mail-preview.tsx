import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { EyeIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useDebounce } from "use-debounce";
import { useLocale, useTranslations } from "use-intl";

import { useLanguages } from "@/components/languages-provider";
import {
  Card,
  CardHeader,
  CardContent,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminIdentity } from "@/tanstack/admin/identity";

import type { AdminBulkMailInput } from "./bulk-mail-mutations";

import { previewAdminBulkMail } from "./bulk-mail-mutations";
import { adminBulkMailQueryRoot } from "./bulk-mail-query";

const PREVIEW_DEBOUNCE_MS = 800;

/**
 * The real email, rendered by the API with the site's template, in a chosen
 * language - addressed to the admin, so placeholders show their name.
 */
export const BulkMailPreview = ({
  body,
  kind,
  subject,
}: Pick<AdminBulkMailInput, "body" | "kind" | "subject">) => {
  const t = useTranslations("admin.bulk_mail.preview");
  const locale = useLocale();
  const languages = useLanguages();
  const adminUserId = useAdminIdentity();
  const [languageCode, setLanguageCode] = React.useState(
    languages.some(language => language.code === locale)
      ? locale
      : (languages[0]?.code ?? locale),
  );
  const [debounced] = useDebounce(
    { body, kind, languageCode, subject },
    PREVIEW_DEBOUNCE_MS,
    { equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  const hasContent = debounced.subject.length > 0 || debounced.body.length > 0;
  const query = useQuery({
    enabled: hasContent,
    placeholderData: keepPreviousData,
    queryFn: async () => await previewAdminBulkMail(debounced),
    queryKey: [...adminBulkMailQueryRoot(adminUserId), "preview", debounced],
    retry: false,
    staleTime: Infinity,
  });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle render={<h2 />}>{t("title")}</CardTitle>
        {languages.length > 1 ? (
          <Select
            items={languages.map(language => ({
              label: language.name,
              value: language.code,
            }))}
            onValueChange={value => {
              if (typeof value === "string") setLanguageCode(value);
            }}
            value={languageCode}
          >
            <SelectTrigger aria-label={t("language")} className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {languages.map(language => (
                <SelectItem key={language.code} value={language.code}>
                  {language.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!hasContent ? (
          <div className="text-muted-foreground flex h-96 flex-col items-center justify-center gap-2 text-sm">
            <EyeIcon aria-hidden="true" className="size-5" />
            {t("empty")}
          </div>
        ) : query.isPending ? (
          <Skeleton className="h-96 w-full" />
        ) : query.isError && !query.data ? (
          <p
            className="text-destructive flex h-96 items-center justify-center text-sm"
            role="alert"
          >
            {t("error")}
          </p>
        ) : (
          <>
            <p className="text-sm">
              <span className="text-muted-foreground">{t("subject")}</span>{" "}
              <span className="font-medium">{query.data?.subject}</span>
            </p>
            <iframe
              aria-busy={query.isFetching}
              className="h-96 w-full rounded-md border bg-white"
              sandbox=""
              srcDoc={query.data?.html}
              title={t("frame_title")}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
};
