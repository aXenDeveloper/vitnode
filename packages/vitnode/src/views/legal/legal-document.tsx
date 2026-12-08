import type { LegalVersionDetail } from "@vitnode/api/lib/legal";

import { useLocale, useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";

import { formatLegalDate } from "./format";
import { LegalFallbackNotice } from "./legal-fallback-notice";
import { LegalStatusBadge } from "./legal-status-badge";

/**
 * One published version: its title, version number, effective date with the
 * time zone spelled out, status, fallback-language notice, optional summary
 * and full body. Print-friendly (`print:` styles hide the chrome around it).
 */
export const LegalDocument = ({
  actions,
  document,
  headingLevel = 1,
  showSummary = false,
}: {
  actions?: React.ReactNode;
  document: LegalVersionDetail;
  headingLevel?: 1 | 2;
  showSummary?: boolean;
}) => {
  const t = useTranslations("core.legal");
  const locale = useLocale();
  const Heading = headingLevel === 1 ? "h1" : "h2";

  return (
    <article className="flex flex-col gap-6" lang={document.languageCode}>
      <header className="flex flex-col gap-3 border-b pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm font-medium">
            {t("version", { version: document.version })}
          </span>
          <LegalStatusBadge status={document.status} />
        </div>
        <Heading className="text-foreground text-2xl font-bold text-balance sm:text-3xl">
          {document.title}
        </Heading>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t(
            document.status === "upcoming" ? "takes_effect" : "effective_since",
            {
              date: formatLegalDate(document.effectiveAt, locale),
            },
          )}
        </p>
        {actions ? (
          <div className="flex flex-wrap gap-2 print:hidden">{actions}</div>
        ) : null}
      </header>

      {document.isFallback ? (
        <LegalFallbackNotice languageCode={document.languageCode} />
      ) : null}

      {showSummary && document.summary ? (
        <section
          aria-label={t("summary")}
          className="bg-muted flex flex-col gap-2 rounded-lg p-4"
        >
          <h2 className="text-base font-semibold">{t("summary")}</h2>
          <p className="text-sm leading-relaxed whitespace-pre-line">
            {document.summary}
          </p>
        </section>
      ) : null}

      <RichTextContent
        className="leading-relaxed"
        content={document.body}
        zoomImages={false}
      />
    </article>
  );
};
