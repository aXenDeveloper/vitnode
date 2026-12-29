import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  diffLegalDocuments,
  legalComparePath,
  legalVersionPath,
} from "@vitnode/api/lib/legal";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageTitle } from "@/components/ui/page-title";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";
import { LegalFallbackNotice } from "@/views/legal/legal-fallback-notice";
import {
  legalChangesQueryOptions,
  legalCurrentQueryOptions,
  legalHistoryQueryOptions,
  legalVersionQueryOptions,
} from "@/views/legal/legal-query";
import { LegalReader } from "@/views/legal/legal-reader";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";
import { LegalPrintButton } from "@/views/legal/print-button";

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="container mx-auto flex max-w-3xl flex-col gap-6 p-4 print:max-w-none print:p-0">
    {children}
  </div>
);

/** The announced next version, ahead of its effective date. */
const UpcomingNotice = ({
  effectiveAt,
  kind,
  version,
}: {
  effectiveAt: string;
  kind: LegalDocumentKind;
  version: number;
}) => {
  const t = useTranslations("core.legal");
  const locale = useLocale();

  return (
    <Alert className="print:hidden" variant="info">
      <AlertDescription className="flex flex-col gap-2">
        <span>
          {t("upcoming_notice", {
            date: formatLegalDate(effectiveAt, locale),
            version,
          })}
        </span>
        <span className="flex flex-wrap gap-4">
          <Link
            className="font-medium underline-offset-4 hover:underline"
            to={legalVersionPath(kind, version)}
          >
            {t("upcoming_read", { version })}
          </Link>
          <Link
            className="font-medium underline-offset-4 hover:underline"
            to={legalComparePath(kind, version)}
          >
            {t("changes.link")}
          </Link>
        </span>
      </AlertDescription>
    </Alert>
  );
};

/** `/terms` and `/privacy`: the effective version, and the upcoming one if announced. */
export const LegalDocumentScreen = ({ kind }: { kind: LegalDocumentKind }) => {
  const locale = useLocale();
  const t = useTranslations("core.legal");
  const { data } = useSuspenseQuery(legalCurrentQueryOptions(kind, locale));
  const { data: history } = useSuspenseQuery(
    legalHistoryQueryOptions(kind, locale),
  );
  const { effective, upcoming } = data;
  const notice = upcoming ? (
    <UpcomingNotice
      effectiveAt={upcoming.effectiveAt}
      kind={kind}
      version={upcoming.version}
    />
  ) : null;

  if (!effective) {
    return (
      <Frame>
        {notice}
        <PageTitle desc={t("not_effective_yet")} h1={t(`kind.${kind}`)} />
      </Frame>
    );
  }

  return (
    <LegalReader
      document={effective}
      kind={kind}
      notice={notice}
      versions={history.versions}
    />
  );
};

/** `/{kind}/versions/{version}`: the effective or upcoming version by number. */
export const LegalVersionScreen = ({
  kind,
  version,
}: {
  kind: LegalDocumentKind;
  version: number;
}) => {
  const locale = useLocale();
  const { data } = useSuspenseQuery(
    legalVersionQueryOptions(kind, version, locale),
  );
  const { data: history } = useSuspenseQuery(
    legalHistoryQueryOptions(kind, locale),
  );

  return (
    <LegalReader document={data} kind={kind} versions={history.versions} />
  );
};

/** `/{kind}/versions/{version}/changes`: what changed against an earlier version. */
export const LegalChangesScreen = ({
  from,
  kind,
  version,
}: {
  from: null | number;
  kind: LegalDocumentKind;
  version: number;
}) => {
  const locale = useLocale();
  const t = useTranslations("core.legal");
  const { data } = useSuspenseQuery(
    legalChangesQueryOptions(kind, version, from ?? undefined, locale),
  );
  const { after, before, languageMismatch } = data;
  const blocks = diffLegalDocuments(before?.body, after.body);

  return (
    <Frame>
      <PageTitle
        back={{
          href: legalVersionPath(kind, version),
          label: t("version", { version }),
        }}
        desc={
          before
            ? t("changes.desc", {
                before: before.version,
                after: after.version,
              })
            : t("changes.first")
        }
        h1={t("changes.title", { document: after.title, version })}
      >
        <LegalPrintButton />
      </PageTitle>
      {languageMismatch && before ? (
        <Alert variant="warning">
          <AlertDescription>
            {t("changes.language_mismatch", {
              after: languageName(after.languageCode, locale),
              before: languageName(before.languageCode, locale),
            })}
          </AlertDescription>
        </Alert>
      ) : after.isFallback ? (
        <LegalFallbackNotice languageCode={after.languageCode} />
      ) : null}
      {after.summary ? (
        <section className="bg-muted flex flex-col gap-2 rounded-lg p-4">
          <h2 className="text-base font-semibold">{t("summary")}</h2>
          <p className="text-sm leading-relaxed whitespace-pre-line">
            {after.summary}
          </p>
        </section>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <LegalStatusBadge status={after.status} />
        <span className="text-muted-foreground">
          {t(after.status === "upcoming" ? "takes_effect" : "effective_since", {
            date: formatLegalDate(after.effectiveAt, locale),
          })}
        </span>
      </div>
      <LegalDiff blocks={blocks} />
    </Frame>
  );
};
