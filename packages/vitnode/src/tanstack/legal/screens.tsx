import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  diffLegalDocuments,
  legalComparePath,
  legalHistoryPath,
  legalVersionPath,
} from "@vitnode/api/lib/legal";
import { GitCompareIcon, HistoryIcon } from "lucide-react";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";
import { LegalDocument } from "@/views/legal/legal-document";
import { LegalFallbackNotice } from "@/views/legal/legal-fallback-notice";
import {
  legalChangesQueryOptions,
  legalCurrentQueryOptions,
  legalHistoryQueryOptions,
  legalVersionQueryOptions,
} from "@/views/legal/legal-query";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";
import { LegalPrintButton } from "@/views/legal/print-button";

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="container mx-auto flex max-w-3xl flex-col gap-6 p-4 print:max-w-none print:p-0">
    {children}
  </div>
);

const HistoryLink = ({ kind }: { kind: LegalDocumentKind }) => {
  const t = useTranslations("core.legal");

  return (
    <Button
      nativeButton={false}
      render={<Link to={legalHistoryPath(kind)} />}
      size="sm"
      variant="outline"
    >
      <HistoryIcon aria-hidden="true" />
      {t("history.link")}
    </Button>
  );
};

const CompareLink = ({
  from,
  kind,
  version,
}: {
  from?: number;
  kind: LegalDocumentKind;
  version: number;
}) => {
  const t = useTranslations("core.legal");

  return (
    <Button
      nativeButton={false}
      render={<Link to={legalComparePath(kind, version, from)} />}
      size="sm"
      variant="outline"
    >
      <GitCompareIcon aria-hidden="true" />
      {t("changes.link")}
    </Button>
  );
};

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
  const { effective, upcoming } = data;

  return (
    <Frame>
      {upcoming ? (
        <UpcomingNotice
          effectiveAt={upcoming.effectiveAt}
          kind={kind}
          version={upcoming.version}
        />
      ) : null}
      {effective ? (
        <LegalDocument
          actions={
            <>
              <HistoryLink kind={kind} />
              {effective.version > 1 ? (
                <CompareLink kind={kind} version={effective.version} />
              ) : null}
              <LegalPrintButton />
            </>
          }
          document={effective}
        />
      ) : (
        <PageTitle desc={t("not_effective_yet")} h1={t(`kind.${kind}`)}>
          <HistoryLink kind={kind} />
        </PageTitle>
      )}
    </Frame>
  );
};

/** `/{kind}/versions/{version}`: one version by its permanent number. */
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

  return (
    <Frame>
      <LegalDocument
        actions={
          <>
            <HistoryLink kind={kind} />
            {version > 1 ? <CompareLink kind={kind} version={version} /> : null}
            <LegalPrintButton />
          </>
        }
        document={data}
        showSummary
      />
    </Frame>
  );
};

/** `/{kind}/versions`: every announced version, newest first. */
export const LegalHistoryScreen = ({ kind }: { kind: LegalDocumentKind }) => {
  const locale = useLocale();
  const t = useTranslations("core.legal");
  const { data } = useSuspenseQuery(legalHistoryQueryOptions(kind, locale));

  return (
    <Frame>
      <PageTitle
        back={{ href: `/${kind}`, label: t(`kind.${kind}`) }}
        desc={t("history.desc")}
        h1={t("history.title", { document: t(`kind.${kind}`) })}
      />
      {data.versions.length === 0 ? (
        <p className="text-muted-foreground leading-relaxed">
          {t("history.empty")}
        </p>
      ) : (
        <ol className="flex flex-col divide-y rounded-lg border">
          {data.versions.map(item => (
            <li
              className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              key={item.id}
            >
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    className="font-semibold underline-offset-4 hover:underline"
                    to={legalVersionPath(kind, item.version)}
                  >
                    {t("version", { version: item.version })} - {item.title}
                  </Link>
                  <LegalStatusBadge status={item.status} />
                  {kind === "terms" && item.action === "require" ? (
                    <span className="text-muted-foreground text-xs">
                      {t("history.requires_acceptance")}
                    </span>
                  ) : null}
                </div>
                <span className="text-muted-foreground text-sm">
                  {t(
                    item.status === "upcoming"
                      ? "takes_effect"
                      : "effective_since",
                    {
                      date: formatLegalDate(item.effectiveAt, locale),
                    },
                  )}
                </span>
              </div>
              {item.version > 1 ? (
                <Link
                  className="text-sm font-medium underline-offset-4 hover:underline"
                  to={legalComparePath(kind, item.version)}
                >
                  {t("history.compare_previous")}
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Frame>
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
