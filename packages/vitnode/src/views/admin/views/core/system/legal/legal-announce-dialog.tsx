import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQueryClient } from "@tanstack/react-query";
import { MegaphoneIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LEGAL_QUERY_ROOT } from "@/views/legal/legal-query";

import {
  adminLegalQueryRoot,
  announceAdminLegalDraft,
  legalAdminErrorCode,
} from "./legal-admin-query";

const ANNOUNCE_ERRORS = [
  "STALE_DRAFT",
  "UPCOMING_RELEASE_EXISTS",
  "EFFECTIVE_AT_IN_PAST",
  "INCOMPLETE_TRANSLATIONS",
  "EMAIL_UNAVAILABLE",
  "NO_DRAFT",
] as const;

const announceErrorKey = (code: null | string) =>
  ANNOUNCE_ERRORS.find(known => known === code) ?? "unknown";

/** The browser's IANA time zone, spelled out next to every date the dialog shows. */
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The final confirmation before a version is announced: the exact effective
 * moment with its time zone, whether acceptance will be required, and the
 * languages. One request key per opening, so a retried click (or a lost
 * response) never announces twice.
 */
export const LegalAnnounceDialog = ({
  documentTitle,
  draftRevision,
  effectiveAt,
  kind,
  languages,
  nextVersion,
  onAnnounced,
  onOpenChange,
  open,
  requiresAcceptance,
}: {
  documentTitle: string;
  draftRevision: number;
  effectiveAt: null | string;
  kind: LegalDocumentKind;
  languages: readonly string[];
  nextVersion: number;
  onAnnounced: () => Promise<void> | void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  requiresAcceptance: boolean;
}) => {
  const t = useTranslations("admin.system.legal.announce");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [isAnnouncing, setIsAnnouncing] = React.useState(false);
  // Kept for the whole opening: a second click after a lost response sends
  // the same key, and the API answers with the version it already created.
  const [requestKey, setRequestKey] = React.useState<null | string>(null);
  const timeZone = browserTimeZone();

  const onConfirm = async () => {
    const key = requestKey ?? crypto.randomUUID();
    setRequestKey(key);
    setIsAnnouncing(true);
    try {
      const result = await announceAdminLegalDraft(kind, {
        draftRevision,
        requestKey: key,
      });
      if (isAdminMutationError(result)) {
        toast.error(t("error_title"), {
          description: t(
            `errors.${announceErrorKey(legalAdminErrorCode(result.error.message))}`,
          ),
        });

        return;
      }
      toast.success(t("success_title", { version: result.data.version }), {
        description: t("success_desc", {
          date: formatLegalDate(result.data.effectiveAt, locale, timeZone),
        }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminLegalQueryRoot }),
        queryClient.invalidateQueries({ queryKey: LEGAL_QUERY_ROOT }),
      ]);
      onOpenChange(false);
      await onAnnounced();
    } finally {
      setIsAnnouncing(false);
    }
  };

  return (
    <AlertDialog
      onOpenChange={next => {
        if (!next) setRequestKey(null);
        onOpenChange(next);
      }}
      open={open}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-balance">
            {t("title", { document: documentTitle, version: nextVersion })}
          </AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-2 text-start leading-relaxed">
            <span className="text-foreground font-medium">
              {effectiveAt
                ? t("effective_at", {
                    date: formatLegalDate(effectiveAt, locale, timeZone),
                    timeZone,
                  })
                : t("effective_now")}
            </span>
            {kind === "terms" ? (
              <span>{requiresAcceptance ? t("requires") : t("informs")}</span>
            ) : null}
            <span>
              {t("languages", {
                languages: languages
                  .map(code => languageName(code, locale))
                  .join(", "),
              })}
            </span>
            <span>{t("desc")}</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isAnnouncing}>
            {t("cancel")}
          </AlertDialogCancel>
          <Button isLoading={isAnnouncing} onClick={() => void onConfirm()}>
            <MegaphoneIcon aria-hidden="true" />
            {t("confirm", { version: nextVersion })}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
