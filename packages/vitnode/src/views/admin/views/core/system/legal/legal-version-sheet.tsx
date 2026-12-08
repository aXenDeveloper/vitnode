import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { pickLegalTranslation } from "@vitnode/api/lib/legal";
import { RefreshCwIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";

import {
  adminLegalAcceptancesQueryOptions,
  adminLegalDeliveriesQueryOptions,
  adminLegalQueryRoot,
  adminLegalVersionQueryOptions,
  retryAdminLegalDeliveries,
} from "./legal-admin-query";

const DELIVERY_STATUSES = [
  "queued",
  "attempted",
  "accepted",
  "skipped",
  "failed",
] as const;
type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

const STATUS_VARIANT = {
  accepted: "success",
  attempted: "outline",
  failed: "destructive",
  queued: "outline",
  skipped: "secondary",
} as const;

const SKIP_REASONS = [
  "deleted",
  "deletion_pending",
  "no_email",
  "unverified_email",
] as const;
const isSkipReason = (value: string): value is (typeof SKIP_REASONS)[number] =>
  SKIP_REASONS.some(reason => reason === value);

const SectionPending = () => (
  <div aria-busy="true" className="flex flex-col gap-2">
    <Skeleton className="h-8 w-full" />
    <Skeleton className="h-8 w-full" />
    <Skeleton className="h-8 w-2/3" />
  </div>
);

const LoadError = ({ onRetry }: { onRetry: () => void }) => {
  const t = useTranslations("admin.system.legal");

  return (
    <Empty role="alert">
      <EmptyHeader>
        <EmptyTitle>{t("load_error.title")}</EmptyTitle>
        <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
      </EmptyHeader>
      <Button onClick={onRetry} size="sm" variant="outline">
        <RefreshCwIcon aria-hidden="true" />
        {t("load_error.retry")}
      </Button>
    </Empty>
  );
};

const TextTab = ({
  kind,
  version,
}: {
  kind: LegalDocumentKind;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();
  const query = useQuery(adminLegalVersionQueryOptions(kind, version));
  const [language, setLanguage] = React.useState<null | string>(null);

  if (query.isPending) return <SectionPending />;
  if (query.isError) return <LoadError onRetry={() => void query.refetch()} />;

  const translation = pickLegalTranslation(
    query.data.translations,
    language ?? locale,
    query.data.defaultLanguageCode,
  )?.translation;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Label htmlFor="legal-version-language">{t("language")}</Label>
        <NativeSelect
          className="w-full sm:w-56"
          id="legal-version-language"
          onChange={event => {
            setLanguage(event.target.value);
          }}
          size="sm"
          value={translation?.languageCode ?? ""}
        >
          {query.data.translations.map(item => (
            <NativeSelectOption
              key={item.languageCode}
              value={item.languageCode}
            >
              {languageName(item.languageCode, locale)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {translation ? (
        <article
          className="flex flex-col gap-3"
          lang={translation.languageCode}
        >
          <h3 className="text-lg font-semibold text-balance">
            {translation.title}
          </h3>
          {translation.summary ? (
            <p className="bg-muted rounded-lg p-3 text-sm leading-relaxed whitespace-pre-line">
              {translation.summary}
            </p>
          ) : null}
          {kind === "terms" && translation.acceptanceLabel ? (
            <p className="text-sm">
              <span className="font-medium">
                {t("fields.acceptance_label")}:{" "}
              </span>
              {translation.acceptanceLabel}
            </p>
          ) : null}
          <RichTextContent
            className="leading-relaxed"
            content={translation.body}
            zoomImages={false}
          />
        </article>
      ) : null}
    </div>
  );
};

const EmailsTab = ({
  failed,
  kind,
  version,
}: {
  failed: number;
  kind: LegalDocumentKind;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const canRetry = useAdminPermission({
    plugin: "@vitnode/core",
    module: "legal",
    permission: "can_retry_deliveries",
  });
  const [status, setStatus] = React.useState<DeliveryStatus | undefined>();
  const [cursors, setCursors] = React.useState<number[]>([]);
  const [isRetrying, setIsRetrying] = React.useState(false);
  const cursor = cursors.at(-1);
  const query = useQuery({
    ...adminLegalDeliveriesQueryOptions({ cursor, kind, status, version }),
    placeholderData: keepPreviousData,
  });

  const onRetry = async () => {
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
        description: t("retry.success_desc", { count: result.data.retried }),
      });
      await queryClient.invalidateQueries({ queryKey: adminLegalQueryRoot });
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {canRetry && failed > 0 ? (
        <Alert variant="warning">
          <AlertDescription className="flex flex-col gap-2">
            <span>{t("retry.desc", { count: failed })}</span>
            <span>
              <Button
                isLoading={isRetrying}
                onClick={() => void onRetry()}
                size="sm"
              >
                <RefreshCwIcon aria-hidden="true" />
                {t("retry.action", { count: failed })}
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="legal-delivery-status">{t("deliveries.status")}</Label>
        <NativeSelect
          className="w-full sm:w-48"
          id="legal-delivery-status"
          onChange={event => {
            setCursors([]);
            setStatus(
              (event.target.value || undefined) as DeliveryStatus | undefined,
            );
          }}
          size="sm"
          value={status ?? ""}
        >
          <NativeSelectOption value="">
            {t("deliveries.all")}
          </NativeSelectOption>
          {DELIVERY_STATUSES.map(item => (
            <NativeSelectOption key={item} value={item}>
              {t(`deliveries.statuses.${item}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {query.isPending ? (
        <SectionPending />
      ) : query.isError ? (
        <LoadError onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("deliveries.empty")}</p>
      ) : (
        <div
          aria-busy={query.isFetching}
          className="overflow-x-auto rounded-lg border"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("deliveries.member")}</TableHead>
                <TableHead>{t("deliveries.status")}</TableHead>
                <TableHead>{t("deliveries.details")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map(item => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Link
                      className="font-medium underline-offset-4 hover:underline"
                      to={`/admin/core/users/${item.user.id}`}
                    >
                      {item.user.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[item.status]}>
                      {t(`deliveries.statuses.${item.status}`)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    <span className="flex flex-col gap-0.5">
                      <span>
                        {t("deliveries.attempts", { count: item.attempts })} ·{" "}
                        {formatLegalDate(item.updatedAt, locale)}
                      </span>
                      {item.skipReason && isSkipReason(item.skipReason) ? (
                        <span>
                          {t(`deliveries.skip_reasons.${item.skipReason}`)}
                        </span>
                      ) : null}
                      {item.lastError ? <span>{item.lastError}</span> : null}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex gap-2">
        {cursors.length > 0 ? (
          <Button
            onClick={() => {
              setCursors(previous => previous.slice(0, -1));
            }}
            size="sm"
            variant="outline"
          >
            {t("previous")}
          </Button>
        ) : null}
        {query.data?.nextCursor ? (
          <Button
            onClick={() => {
              const next = query.data?.nextCursor;
              if (next) setCursors(previous => [...previous, next]);
            }}
            size="sm"
            variant="outline"
          >
            {t("next")}
          </Button>
        ) : null}
      </div>
    </div>
  );
};

const AcceptancesTab = ({ version }: { version: number }) => {
  const t = useTranslations("admin.system.legal");
  const tSource = useTranslations("core.legal.records.source");
  const locale = useLocale();
  const [cursors, setCursors] = React.useState<number[]>([]);
  const query = useQuery({
    ...adminLegalAcceptancesQueryOptions({
      cursor: cursors.at(-1),
      kind: "terms",
      version,
    }),
    placeholderData: keepPreviousData,
  });

  if (query.isPending) return <SectionPending />;
  if (query.isError) return <LoadError onRetry={() => void query.refetch()} />;

  return (
    <div className="flex flex-col gap-4">
      {query.data.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {t("acceptances.empty")}
        </p>
      ) : (
        <div
          aria-busy={query.isFetching}
          className="overflow-x-auto rounded-lg border"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("deliveries.member")}</TableHead>
                <TableHead>{t("acceptances.accepted_at")}</TableHead>
                <TableHead>{t("language")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map(item => (
                <TableRow key={item.user.id}>
                  <TableCell>
                    <Link
                      className="font-medium underline-offset-4 hover:underline"
                      to={`/admin/core/users/${item.user.id}`}
                    >
                      {item.user.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm">
                    <span className="flex flex-col gap-0.5">
                      <span>{formatLegalDate(item.acceptedAt, locale)}</span>
                      <span className="text-muted-foreground text-xs">
                        {item.source === "sign_up" || item.source === "prompt"
                          ? tSource(item.source)
                          : item.source}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">
                    {languageName(item.languageCode, locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex gap-2">
        {cursors.length > 0 ? (
          <Button
            onClick={() => {
              setCursors(previous => previous.slice(0, -1));
            }}
            size="sm"
            variant="outline"
          >
            {t("previous")}
          </Button>
        ) : null}
        {query.data.nextCursor ? (
          <Button
            onClick={() => {
              const next = query.data.nextCursor;
              if (next) setCursors(previous => [...previous, next]);
            }}
            size="sm"
            variant="outline"
          >
            {t("next")}
          </Button>
        ) : null}
      </div>
    </div>
  );
};

/**
 * One announced version in a side sheet: its text in every language, the
 * member-level announcement emails (with retry for failed ones) and, for
 * the Terms, who accepted it. Records need `legal:can_view_records`.
 */
export const LegalVersionSheet = ({
  kind,
  onClose,
  version,
}: {
  kind: LegalDocumentKind;
  onClose: () => void;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const locale = useLocale();
  const canViewRecords = useAdminPermission({
    plugin: "@vitnode/core",
    module: "legal",
    permission: "can_view_records",
  });
  const detail = useQuery(adminLegalVersionQueryOptions(kind, version));

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
        side="right"
      >
        <SheetHeader className="border-b pe-12">
          <SheetTitle className="text-balance">
            {tKind(kind)} - {t("version_number", { version })}
          </SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-2">
            {detail.data ? (
              <>
                <LegalStatusBadge status={detail.data.status} />
                <span>{formatLegalDate(detail.data.effectiveAt, locale)}</span>
                {detail.data.publishedBy ? (
                  <span>
                    {t("published_by", { name: detail.data.publishedBy.name })}
                  </span>
                ) : null}
              </>
            ) : null}
          </SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto p-4">
          <Tabs className="gap-4" defaultValue="text">
            <TabsList>
              <TabsTrigger value="text">{t("tabs.text")}</TabsTrigger>
              {canViewRecords ? (
                <TabsTrigger value="emails">{t("tabs.emails")}</TabsTrigger>
              ) : null}
              {canViewRecords && kind === "terms" ? (
                <TabsTrigger value="acceptances">
                  {t("tabs.acceptances")}
                </TabsTrigger>
              ) : null}
            </TabsList>
            <TabsPanels>
              <TabsContent value="text">
                <TextTab kind={kind} version={version} />
              </TabsContent>
              {canViewRecords ? (
                <TabsContent value="emails">
                  <EmailsTab
                    failed={detail.data?.deliveries.failed ?? 0}
                    kind={kind}
                    version={version}
                  />
                </TabsContent>
              ) : null}
              {canViewRecords && kind === "terms" ? (
                <TabsContent value="acceptances">
                  <AcceptancesTab version={version} />
                </TabsContent>
              ) : null}
            </TabsPanels>
          </Tabs>
        </div>
      </SheetContent>
    </Dialog>
  );
};
