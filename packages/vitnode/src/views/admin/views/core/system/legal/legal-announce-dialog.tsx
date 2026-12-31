import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { MegaphoneIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Switch } from "@/components/ui/switch";
import {
  adminErrorBodyOf,
  isAdminMutationError,
} from "@/views/admin/views/core/shared/admin-mutation";
import { formatLegalDate, languageName } from "@/views/legal/format";
import { LEGAL_QUERY_ROOT } from "@/views/legal/legal-query";

import {
  adminLegalQueryRoot,
  announceAdminLegalDraft,
} from "./legal-admin-query";

const ANNOUNCE_ERRORS = [
  "STALE_DRAFT",
  "EFFECTIVE_AT_IN_PAST",
  "INCOMPLETE_TRANSLATIONS",
  "EMAIL_UNAVAILABLE",
  "NO_DRAFT",
] as const;

const announceErrorKey = (code: string | undefined) =>
  ANNOUNCE_ERRORS.find(known => known === code) ?? "unknown";

/** The browser's IANA time zone, spelled out next to every date the dialog shows. */
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether a replaced version is emailed again; off while no adapter is configured. */
const NotifyMembersField = ({
  canEmail,
  checked,
  disabled,
  onCheckedChange,
  version,
}: {
  canEmail: boolean;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
  version: number;
}) => {
  const t = useTranslations("admin.system.legal.announce");
  const notifyId = React.useId();

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border px-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5 text-start">
        <span className="text-foreground text-sm font-medium" id={notifyId}>
          {t("notify_label")}
        </span>
        <span
          className="text-muted-foreground text-sm leading-relaxed text-pretty"
          id={`${notifyId}-desc`}
        >
          {canEmail
            ? t(checked ? "notify_on" : "notify_off", {
                version,
              })
            : t("errors.EMAIL_UNAVAILABLE")}
        </span>
      </div>
      <Switch
        aria-describedby={`${notifyId}-desc`}
        aria-labelledby={notifyId}
        checked={canEmail && checked}
        disabled={!canEmail || disabled}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
};

/**
 * The final confirmation before a version is announced: the exact effective
 * moment with its time zone, whether acceptance will be required, and the
 * languages. With `replacing`, it confirms replacing that upcoming version
 * under the same number, with a switch (off by default) to email members
 * again. One request key per opening,
 * so a retried click (or a lost response) never announces twice.
 */
export const LegalAnnounceDialog = ({
  canEmail = true,
  documentTitle,
  draftRevision,
  effectiveAt,
  kind,
  languages,
  nextVersion,
  onAnnounced,
  onOpenChange,
  open,
  replacing,
  requiresAcceptance,
}: {
  /** Whether an email adapter is configured; replacing works without one. */
  canEmail?: boolean;
  documentTitle: string;
  draftRevision: number;
  effectiveAt: null | string;
  kind: LegalDocumentKind;
  languages: readonly string[];
  nextVersion: number;
  onAnnounced: () => Promise<void> | void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** The upcoming version this announcement replaces, if any. */
  replacing?: null | { effectiveAt: string; version: number };
  requiresAcceptance: boolean;
}) => {
  const t = useTranslations("admin.system.legal.announce");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [isAnnouncing, setIsAnnouncing] = React.useState(false);
  const [notifyMembers, setNotifyMembers] = React.useState(false);
  // Kept for the whole opening: a second click after a lost response sends
  // the same key, and the API answers with the version it already created.
  const requestKey = React.useRef<null | string>(null);
  const timeZone = browserTimeZone();

  const onConfirm = async () => {
    requestKey.current ??= crypto.randomUUID();
    const key = requestKey.current;
    setIsAnnouncing(true);
    try {
      const result = await announceAdminLegalDraft(kind, {
        draftRevision,
        notifyMembers: replacing ? notifyMembers : true,
        requestKey: key,
      });
      if (isAdminMutationError(result)) {
        toast.error(t("error_title"), {
          description: t(
            `errors.${announceErrorKey(adminErrorBodyOf(result.error.message)?.code)}`,
          ),
        });

        return;
      }
      toast.success(
        t(replacing ? "replaced_title" : "success_title", {
          version: result.data.version,
        }),
        {
          description: t("success_desc", {
            date: formatLegalDate(result.data.effectiveAt, locale, timeZone),
          }),
        },
      );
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
        if (!next) {
          requestKey.current = null;
          setNotifyMembers(false);
        }
        onOpenChange(next);
      }}
      open={open}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-balance">
            {t(replacing ? "replace_title" : "title", {
              document: documentTitle,
              version: nextVersion,
            })}
          </AlertDialogTitle>
          {replacing ? (
            <Alert variant="warning">
              <AlertDescription className="text-pretty">
                {t("replace_warning", {
                  date: formatLegalDate(
                    replacing.effectiveAt,
                    locale,
                    timeZone,
                  ),
                  version: replacing.version,
                })}
              </AlertDescription>
            </Alert>
          ) : null}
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
            {replacing ? null : <span>{t("desc")}</span>}
          </AlertDialogDescription>
          {replacing ? (
            <NotifyMembersField
              canEmail={canEmail}
              checked={notifyMembers}
              disabled={isAnnouncing}
              onCheckedChange={setNotifyMembers}
              version={replacing.version}
            />
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isAnnouncing}>
            {t("cancel")}
          </AlertDialogCancel>
          <Button isLoading={isAnnouncing} onClick={() => void onConfirm()}>
            <MegaphoneIcon aria-hidden="true" weight="duotone" />
            {t(replacing ? "replace_confirm" : "confirm", {
              version: nextVersion,
            })}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
