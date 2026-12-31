import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { ArrowsClockwiseIcon, GitDiffIcon } from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  diffLegalDocuments,
  pickLegalTranslation,
} from "@vitnode/api/lib/legal";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import {
  formatLegalDate,
  formatLegalDay,
  languageName,
} from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";

import {
  adminLegalQueryRoot,
  adminLegalVersionQueryOptions,
  retryAdminLegalDeliveries,
} from "./legal-admin-query";
import { LegalLoadError } from "./legal-load-error";
import { legalRecipientsOf } from "./legal-versions";

type VersionDetail = Awaited<
  ReturnType<
    NonNullable<ReturnType<typeof adminLegalVersionQueryOptions>["queryFn"]>
  >
>;

/** The editor's page-sized headings, scaled to the panel. */
const PANEL_HEADINGS =
  "[&_h2]:mt-6! [&_h2]:mb-2! [&_h2]:text-lg! [&_h2]:leading-snug! [&_h2]:font-semibold! [&_h2]:tracking-normal! [&_h3]:text-base! [&_h3]:font-semibold!";

const EMAIL_PARTS = [
  { className: "bg-success", key: "delivered" },
  { className: "bg-primary/50", key: "pending" },
  { className: "bg-muted-foreground/30", key: "skipped" },
  { className: "bg-destructive", key: "failed" },
] as const;

const emailCountsOf = ({ deliveries: d }: VersionDetail) => ({
  delivered: d.accepted,
  failed: d.failed,
  pending: d.queued + d.attempted,
  skipped: d.skipped,
});

const SheetPending = () => (
  <div aria-busy="true" className="flex flex-col gap-3 p-6">
    <Skeleton className="h-6 w-2/3" />
    <Skeleton className="h-20 w-full max-w-prose" />
    <Skeleton className="h-4 w-full max-w-prose" />
    <Skeleton className="h-4 w-5/6 max-w-prose" />
  </div>
);

const RailSection = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <section className="flex flex-col gap-3">
    <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
      {title}
    </h3>
    {children}
  </section>
);

const Fact = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex flex-col">
    <dt className="text-muted-foreground text-xs">{label}</dt>
    <dd>{children}</dd>
  </div>
);

/** Queues the failed deliveries again; needs `legal:can_retry_deliveries`. */
const RetryFailed = ({
  failed,
  kind,
  version,
}: {
  failed: number;
  kind: LegalDocumentKind;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal");
  const queryClient = useQueryClient();
  const canRetry = useAdminPermission({
    plugin: "@vitnode/core",
    module: "legal",
    permission: "can_retry_deliveries",
  });
  const [isRetrying, setIsRetrying] = React.useState(false);
  if (!canRetry || failed === 0) return null;

  return (
    <Button
      className="w-full"
      isLoading={isRetrying}
      onClick={async () => {
        setIsRetrying(true);
        try {
          const result = await retryAdminLegalDeliveries(kind, version);
          if (isAdminMutationError(result)) {
            toast.error(t("retry.error_title"), {
              description: t("retry.error_desc"),
            });

            return;
          }
          toast.success(t("retry.success_title"), {
            description: t("retry.success_desc", {
              count: result.data.retried,
            }),
          });
          await queryClient.invalidateQueries({
            queryKey: adminLegalQueryRoot,
          });
        } finally {
          setIsRetrying(false);
        }
      }}
      size="sm"
      variant="outline"
    >
      <ArrowsClockwiseIcon aria-hidden="true" />
      {t("retry.action", { count: failed })}
    </Button>
  );
};

/** The rail: details, the announcement emails and, for the Terms, acceptance. */
const VersionRail = ({
  detail,
  kind,
}: {
  detail: VersionDetail;
  kind: LegalDocumentKind;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();
  const format = useFormatter();
  const counts = emailCountsOf(detail);
  const total = legalRecipientsOf(detail);
  const requires = kind === "terms" && detail.action === "require";

  return (
    <div className="flex flex-col gap-6">
      <RailSection title={t("sheet.details")}>
        <dl className="flex flex-col gap-2.5 text-sm">
          <Fact
            label={
              detail.status === "upcoming"
                ? t("sheet.takes_effect")
                : t("sheet.effective_since")
            }
          >
            {formatLegalDate(detail.effectiveAt, locale)}
          </Fact>
          <Fact label={t("sheet.announced")}>
            {detail.publishedBy
              ? t("sheet.announced_by", {
                  date: formatLegalDay(detail.announcedAt, locale),
                  name: detail.publishedBy.name,
                })
              : formatLegalDay(detail.announcedAt, locale)}
          </Fact>
          <Fact label={t("sheet.after_effect")}>
            {requires ? t("sheet.must_accept") : t("sheet.only_informed")}
          </Fact>
        </dl>
      </RailSection>

      <RailSection title={t("sheet.emails")}>
        {detail.campaign && total > 0 ? (
          <>
            <div
              aria-hidden="true"
              className="bg-muted flex h-2 w-full overflow-hidden rounded-full"
            >
              {EMAIL_PARTS.map(part =>
                counts[part.key] > 0 ? (
                  <span
                    className={cn("h-full", part.className)}
                    key={part.key}
                    style={{ width: `${(counts[part.key] / total) * 100}%` }}
                  />
                ) : null,
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              {EMAIL_PARTS.map(part => (
                <div className="flex min-w-0 flex-col" key={part.key}>
                  <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        part.className,
                      )}
                    />
                    {t(`sheet.email_counts.${part.key}`)}
                  </dt>
                  <dd
                    className={cn(
                      "text-base font-semibold tabular-nums",
                      part.key === "failed" &&
                        counts.failed > 0 &&
                        "text-destructive",
                    )}
                  >
                    {format.number(counts[part.key])}
                  </dd>
                </div>
              ))}
            </dl>
            <RetryFailed
              failed={counts.failed}
              kind={kind}
              version={detail.version}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("email_status.none")}
          </p>
        )}
      </RailSection>

      {kind === "terms" ? (
        <RailSection title={t("sheet.acceptances")}>
          {requires ? (
            <p className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight tabular-nums">
                {format.number(total > 0 ? detail.acceptances / total : 0, {
                  style: "percent",
                })}
              </span>
              <span className="text-muted-foreground text-sm tabular-nums">
                {t("sheet.accepted_of", {
                  count: detail.acceptances,
                  total,
                })}
              </span>
            </p>
          ) : (
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("sheet.informational")}
            </p>
          )}
        </RailSection>
      ) : null}
    </div>
  );
};

type VersionView = "changes" | "text";

type VersionTranslation = VersionDetail["translations"][number];

/** Switches the language, and between the text and what changed in it. */
const VersionToolbar = ({
  detail,
  language,
  onLanguageChange,
  onViewChange,
  view,
}: {
  detail: VersionDetail;
  language: string | undefined;
  onLanguageChange: (language: string) => void;
  onViewChange: (view: VersionView) => void;
  view: VersionView;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();

  return (
    <div className="bg-background/95 sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b px-6 py-3 backdrop-blur">
      {detail.translations.length > 1 ? (
        <ToggleGroup
          aria-label={t("language")}
          className="max-w-full flex-wrap"
          onValueChange={next => {
            const code = next[0];
            if (code) onLanguageChange(code);
          }}
          size="sm"
          value={[language ?? ""]}
          variant="outline"
        >
          {detail.translations.map(item => (
            <ToggleGroupItem key={item.languageCode} value={item.languageCode}>
              {languageName(item.languageCode, locale)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      {detail.version > 1 ? (
        <ToggleGroup
          aria-label={t("sheet.view")}
          className="ms-auto"
          onValueChange={next => {
            const value = next[0];
            if (value === "changes" || value === "text") {
              onViewChange(value);
            }
          }}
          size="sm"
          value={[view]}
          variant="outline"
        >
          <ToggleGroupItem value="text">{t("sheet.full_text")}</ToggleGroupItem>
          <ToggleGroupItem value="changes">
            <GitDiffIcon aria-hidden="true" weight="duotone" />
            {t("sheet.compare", { version: detail.version - 1 })}
          </ToggleGroupItem>
        </ToggleGroup>
      ) : null}
    </div>
  );
};

/**
 * What changed since the version before. Archived versions have no public page,
 * so the comparison lives here.
 */
const VersionChanges = ({
  kind,
  translation,
  version,
}: {
  kind: LegalDocumentKind;
  translation: undefined | VersionTranslation;
  version: number;
}) => {
  const previousQuery = useQuery(
    adminLegalVersionQueryOptions(kind, version - 1),
  );
  const previous = previousQuery.data;
  const previousTranslation =
    previous && translation
      ? pickLegalTranslation(
          previous.translations,
          translation.languageCode,
          previous.defaultLanguageCode,
        )?.translation
      : undefined;

  return (
    <div
      className={cn(
        "flex max-w-prose flex-col gap-4 px-6 py-5",
        PANEL_HEADINGS,
      )}
    >
      {previousQuery.isPending ? (
        <SheetPending />
      ) : previousQuery.isError ? (
        <LegalLoadError
          isLoading={previousQuery.isFetching}
          onRetry={() => void previousQuery.refetch()}
        />
      ) : (
        <LegalDiff
          blocks={diffLegalDocuments(
            previousTranslation?.body,
            translation?.body,
          )}
        />
      )}
    </div>
  );
};

const VersionText = ({
  kind,
  translation,
}: {
  kind: LegalDocumentKind;
  translation: VersionTranslation;
}) => {
  const t = useTranslations("admin.system.legal");

  return (
    <article
      className="flex max-w-prose flex-col gap-4 px-6 py-5"
      lang={translation.languageCode}
    >
      {translation.summary ? (
        <p className="bg-muted/70 rounded-lg px-4 py-3 text-sm leading-relaxed text-pretty whitespace-pre-line">
          {translation.summary}
        </p>
      ) : null}
      {kind === "terms" && translation.acceptanceLabel ? (
        <p className="text-muted-foreground text-sm">
          {t("sheet.members_confirm")}{" "}
          <span className="text-foreground">
            “{translation.acceptanceLabel}”
          </span>
        </p>
      ) : null}
      <RichTextContent
        className={cn("leading-relaxed", PANEL_HEADINGS)}
        content={translation.body}
        zoomImages={false}
      />
    </article>
  );
};

/** The text, or what changed in it, beside the rail of records. */
const VersionBody = ({
  detail,
  kind,
  onLanguageChange,
  onViewChange,
  translation,
  view,
}: {
  detail: VersionDetail;
  kind: LegalDocumentKind;
  onLanguageChange: (language: string) => void;
  onViewChange: (view: VersionView) => void;
  translation: undefined | VersionTranslation;
  view: VersionView;
}) => {
  const t = useTranslations("admin.system.legal");

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_20rem] lg:overflow-hidden">
      <div className="flex min-w-0 flex-col lg:overflow-y-auto">
        {detail.translations.length > 1 || detail.version > 1 ? (
          <VersionToolbar
            detail={detail}
            language={translation?.languageCode}
            onLanguageChange={onLanguageChange}
            onViewChange={onViewChange}
            view={view}
          />
        ) : null}
        {view === "changes" && detail.version > 1 ? (
          <VersionChanges
            kind={kind}
            translation={translation}
            version={detail.version}
          />
        ) : translation ? (
          <VersionText kind={kind} translation={translation} />
        ) : null}
      </div>
      <aside
        aria-label={t("sheet.records")}
        className="bg-muted/40 border-t px-5 py-5 lg:overflow-y-auto lg:border-s lg:border-t-0"
      >
        <VersionRail detail={detail} kind={kind} />
      </aside>
    </div>
  );
};

/**
 * One announced version in a wide side sheet: its text on the left, in any
 * of its languages, with a link to the public comparison with the previous
 * version; a rail on the right with when it took effect, who announced it,
 * how its announcement emails went (with retry for failed ones) and, for the
 * Terms, how many members accepted it.
 */
export const LegalVersionSheet = ({
  kind,
  onClose,
  onClosed,
  open,
  version,
}: {
  kind: LegalDocumentKind;
  /** Starts the close animation; keep the sheet mounted until `onClosed`. */
  onClose: () => void;
  /** Runs once the close animation has finished: unmount the sheet here. */
  onClosed: () => void;
  open: boolean;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const locale = useLocale();
  const query = useQuery({
    ...adminLegalVersionQueryOptions(kind, version),
    // The text never changes, but the status, emails and acceptances do.
    refetchOnMount: true,
  });
  const [language, setLanguage] = React.useState<null | string>(null);
  const [view, setView] = React.useState<VersionView>("text");
  const detail = query.data;
  const translation = detail
    ? pickLegalTranslation(
        detail.translations,
        language ?? locale,
        detail.defaultLanguageCode,
      )?.translation
    : undefined;

  return (
    <Dialog
      onOpenChange={next => {
        if (!next) onClose();
      }}
      onOpenChangeComplete={next => {
        if (!next) onClosed();
      }}
      open={open}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[min(64rem,calc(100%-1.5rem))]"
        side="right"
      >
        <SheetHeader className="gap-1.5 border-b px-6 pe-12 pt-5 pb-4">
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              {tKind(kind)} · {t("version_number", { version })}
            </span>
            {detail ? <LegalStatusBadge status={detail.status} /> : null}
          </span>
          <SheetTitle className="text-xl leading-snug text-balance">
            {translation?.title ?? tKind(kind)}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {t("sheet.description")}
          </SheetDescription>
        </SheetHeader>

        {query.isPending ? (
          <SheetPending />
        ) : !detail ? (
          <LegalLoadError
            className="m-6"
            isLoading={query.isFetching}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <VersionBody
            detail={detail}
            kind={kind}
            onLanguageChange={setLanguage}
            onViewChange={setView}
            translation={translation}
            view={view}
          />
        )}
      </SheetContent>
    </Dialog>
  );
};
