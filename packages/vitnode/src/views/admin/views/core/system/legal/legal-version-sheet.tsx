import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQuery } from "@tanstack/react-query";
import { pickLegalTranslation } from "@vitnode/api/lib/legal";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Dialog } from "@/components/ui/dialog";
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { LegalStatusBadge } from "@/views/legal/legal-status-badge";

import type { VersionView } from "./legal-version-body";

import { adminLegalVersionQueryOptions } from "./legal-admin-query";
import { LegalLoadError } from "./legal-load-error";
import { LegalVersionPending } from "./legal-version-pending";

const LegalVersionBody = React.lazy(
  async () => await import("./legal-version-body"),
);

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
          <LegalVersionPending />
        ) : !detail ? (
          <LegalLoadError
            className="m-6"
            isLoading={query.isFetching}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <React.Suspense fallback={<LegalVersionPending />}>
            <LegalVersionBody
              detail={detail}
              kind={kind}
              onLanguageChange={setLanguage}
              onViewChange={setView}
              translation={translation}
              view={view}
            />
          </React.Suspense>
        )}
      </SheetContent>
    </Dialog>
  );
};
