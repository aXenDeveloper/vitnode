import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { legalDocumentPath, legalVersionPath } from "@vitnode/api/lib/legal";
import { useLocale, useTranslations } from "use-intl";

import { PageTitle } from "@/components/ui/page-title";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { myLegalRecordsQueryOptions } from "@/views/legal/legal-query";

const Section = ({
  children,
  empty,
  isEmpty,
  title,
}: {
  children: React.ReactNode;
  empty: string;
  isEmpty: boolean;
  title: string;
}) => (
  <section className="flex flex-col gap-3">
    <h2 className="text-lg font-semibold text-balance">{title}</h2>
    {isEmpty ? (
      <p className="text-muted-foreground text-sm leading-relaxed">{empty}</p>
    ) : (
      <ul className="flex flex-col divide-y rounded-lg border">{children}</ul>
    )}
  </section>
);

/**
 * `/settings/legal`: the member's own record - every Terms version they
 * accepted (when, in which language, at sign-up or after an update) and the
 * Privacy Policy notices they dismissed. The same rows the data export carries.
 */
export const LegalRecordsPanel = () => {
  const t = useTranslations("core.legal");
  const locale = useLocale();
  const { data } = useSuspenseQuery(myLegalRecordsQueryOptions(locale));

  return (
    <div className="flex flex-col gap-8">
      <PageTitle desc={t("records.desc")} h2={t("records.title")} />

      <Section
        empty={t("records.acceptances_empty")}
        isEmpty={data.acceptances.length === 0}
        title={t("records.acceptances")}
      >
        {data.acceptances.map(item => (
          <li className="flex flex-col gap-1 p-4" key={item.version}>
            <Link
              className="font-medium underline-offset-4 hover:underline"
              to={legalVersionPath("terms", item.version)}
            >
              {t("version", { version: item.version })} - {item.title}
            </Link>
            <span className="text-muted-foreground text-sm">
              {t("records.accepted_on", {
                date: formatLegalDate(item.acceptedAt, locale),
                language: languageName(item.languageCode, locale),
              })}
              {" · "}
              {item.source === "sign_up" || item.source === "prompt"
                ? t(`records.source.${item.source}`)
                : item.source}
            </span>
          </li>
        ))}
      </Section>

      <Section
        empty={t("records.dismissals_empty")}
        isEmpty={data.dismissals.length === 0}
        title={t("records.dismissals")}
      >
        {data.dismissals.map(item => (
          <li className="flex flex-col gap-1 p-4" key={item.version}>
            <Link
              className="font-medium underline-offset-4 hover:underline"
              to={legalVersionPath("privacy", item.version)}
            >
              {t("version", { version: item.version })} - {item.title}
            </Link>
            <span className="text-muted-foreground text-sm">
              {t("records.dismissed_on", {
                date: formatLegalDate(item.dismissedAt, locale),
              })}
            </span>
          </li>
        ))}
      </Section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">{t("records.documents")}</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link
            className="font-medium underline-offset-4 hover:underline"
            to={legalDocumentPath("terms")}
          >
            {t("kind.terms")}
          </Link>
          <Link
            className="font-medium underline-offset-4 hover:underline"
            to={legalDocumentPath("privacy")}
          >
            {t("kind.privacy")}
          </Link>
        </div>
      </section>
    </div>
  );
};
