import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { Link } from "@tanstack/react-router";
import { legalDocumentPath } from "@vitnode/api/lib/legal";
import { ExternalLinkIcon, EyeIcon, PencilIcon } from "lucide-react";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";

import type {
  AdminLegalDocument,
  AdminLegalOverview,
  AdminLegalVersion,
} from "./legal-admin-query";

import { LegalEmailStatus } from "./legal-email-status";

const LegalVersionSheet = React.lazy(async () => ({
  default: (await import("./legal-version-sheet")).LegalVersionSheet,
}));

const Fact = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex flex-col gap-1 rounded-lg border p-4">
    <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
      {label}
    </span>
    <div className="flex flex-col gap-1 text-sm leading-relaxed">
      {children}
    </div>
  </div>
);

const VersionFact = ({
  empty,
  label,
  version,
}: {
  empty: string;
  label: string;
  version: AdminLegalVersion | null;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();

  return (
    <Fact label={label}>
      {version ? (
        <>
          <span className="font-medium">
            {t("version_title", {
              title: version.title,
              version: version.version,
            })}
          </span>
          <span className="text-muted-foreground">
            {t(
              version.status === "upcoming"
                ? "takes_effect"
                : "effective_since",
              {
                date: formatLegalDate(version.effectiveAt, locale),
              },
            )}
          </span>
          <LegalEmailStatus version={version} />
        </>
      ) : (
        <span className="text-muted-foreground">{empty}</span>
      )}
    </Fact>
  );
};

const DocumentCard = ({
  document,
  onOpenVersion,
}: {
  document: AdminLegalDocument;
  onOpenVersion: (version: number) => void;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const locale = useLocale();
  const canEdit = useAdminPermission({
    plugin: "@vitnode/core",
    module: "legal",
    permission: "can_edit",
  });
  const { draft } = document;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg text-balance">
          {tKind(document.kind)}
        </CardTitle>
        <CardDescription>{t(`desc_${document.kind}`)}</CardDescription>
        <CardAction className="flex flex-wrap gap-2">
          {document.effective ? (
            <Button
              nativeButton={false}
              render={
                <Link target="_blank" to={legalDocumentPath(document.kind)} />
              }
              size="sm"
              variant="outline"
            >
              <ExternalLinkIcon aria-hidden="true" />
              {t("public_page")}
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              nativeButton={false}
              render={<Link to={`/admin/core/system/legal/${document.kind}`} />}
              size="sm"
            >
              <PencilIcon aria-hidden="true" />
              {t("edit_draft")}
            </Button>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="grid gap-3 md:grid-cols-3">
          <VersionFact
            empty={t("no_effective")}
            label={t("effective")}
            version={document.effective}
          />
          <VersionFact
            empty={t("no_upcoming")}
            label={t("upcoming")}
            version={document.upcoming}
          />
          <Fact label={t("draft")}>
            {draft.revision === 0 ? (
              <span className="text-muted-foreground">{t("no_draft")}</span>
            ) : draft.announcedVersion ? (
              <span className="text-muted-foreground">
                {t("draft_announced", { version: draft.announcedVersion })}
              </span>
            ) : (
              <>
                <span className="font-medium">
                  {t("draft_revision", { revision: draft.revision })}
                </span>
                <span className="text-muted-foreground">
                  {draft.languages
                    .map(code => languageName(code, locale))
                    .join(", ")}
                </span>
                {draft.updatedAt ? (
                  <span className="text-muted-foreground">
                    {t("draft_updated", {
                      date: formatLegalDate(draft.updatedAt, locale),
                      name: draft.updatedBy?.name ?? "-",
                    })}
                  </span>
                ) : null}
              </>
            )}
          </Fact>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t("history")}</h3>
          {document.versions.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {t("history_empty")}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("columns.version")}</TableHead>
                    <TableHead>{t("columns.status")}</TableHead>
                    <TableHead>{t("columns.effective")}</TableHead>
                    <TableHead>{t("columns.emails")}</TableHead>
                    {document.kind === "terms" ? (
                      <TableHead>{t("columns.acceptances")}</TableHead>
                    ) : null}
                    <TableHead>
                      <span className="sr-only">{t("columns.actions")}</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {document.versions.map(version => (
                    <TableRow key={version.id}>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="font-medium">
                            {t("version_title", {
                              title: version.title,
                              version: version.version,
                            })}
                          </span>
                          {document.kind === "terms" ? (
                            <Badge className="w-fit" variant="outline">
                              {t(`action.${version.action}`)}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <LegalStatusBadge status={version.status} />
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {formatLegalDate(version.effectiveAt, locale)}
                      </TableCell>
                      <TableCell>
                        <LegalEmailStatus version={version} />
                      </TableCell>
                      {document.kind === "terms" ? (
                        <TableCell className="tabular-nums">
                          {version.acceptances}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-end">
                        <Button
                          onClick={() => {
                            onOpenVersion(version.version);
                          }}
                          size="sm"
                          variant="ghost"
                        >
                          <EyeIcon aria-hidden="true" />
                          {t("view")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * AdminCP → System → Legal documents: per document, what is effective, what
 * is coming, the state of the draft, every announced version and the email
 * campaign behind each one.
 */
export const LegalOverview = ({
  data,
  description,
  title,
}: {
  data: AdminLegalOverview;
  description: string;
  title: string;
}) => {
  const t = useTranslations("admin.system.legal");
  const [opened, setOpened] = React.useState<null | {
    kind: LegalDocumentKind;
    version: number;
  }>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle desc={description} h1={title} />
      {data.emailConfigured ? null : (
        <Alert variant="warning">
          <AlertTitle>{t("no_email_title")}</AlertTitle>
          <AlertDescription>{t("no_email_desc")}</AlertDescription>
        </Alert>
      )}
      {data.documents.map(document => (
        <DocumentCard
          document={document}
          key={document.kind}
          onOpenVersion={version => {
            setOpened({ kind: document.kind, version });
          }}
        />
      ))}
      {opened ? (
        <React.Suspense fallback={null}>
          <LegalVersionSheet
            kind={opened.kind}
            onClose={() => {
              setOpened(null);
            }}
            version={opened.version}
          />
        </React.Suspense>
      ) : null}
    </div>
  );
};
