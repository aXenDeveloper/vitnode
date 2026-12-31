import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import {
  ArrowsClockwiseIcon,
  EyeIcon,
  MegaphoneIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  diffLegalDocuments,
  legalDraftIssues,
  pickLegalTranslation,
} from "@vitnode/api/lib/legal";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { languageName } from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";

import type { AdminLegalDocument, AdminLegalDraft } from "./legal-admin-query";

import {
  adminLegalDraftQueryOptions,
  adminLegalQueryRoot,
  adminLegalVersionQueryOptions,
  previewAdminLegalEmail,
} from "./legal-admin-query";
import { LegalAnnounceDialog } from "./legal-announce-dialog";
import { LegalLoadError } from "./legal-load-error";
import { useHasUnsavedLegalDraft } from "./legal-unsaved";

/** The saved draft's languages, issues and what announcing it would create. */
const useSavedDraft = ({
  defaultLanguageCode,
  document,
  draft,
}: {
  defaultLanguageCode: string;
  document: AdminLegalDocument;
  draft: AdminLegalDraft;
}) => {
  const hasDraft =
    draft.revision > 0 &&
    draft.translations.length > 0 &&
    draft.announcedVersion === null;

  return {
    hasDraft,
    issues: hasDraft
      ? legalDraftIssues(draft.translations, {
          defaultLanguageCode,
          kind: document.kind,
        })
      : [],
    languages: draft.translations.map(item => item.languageCode),
    // While a version is upcoming, announcing replaces it under its number.
    nextVersion:
      document.upcoming?.version ??
      Math.max(0, ...document.versions.map(item => item.version)) + 1,
  };
};

const PANEL_BODY =
  "leading-relaxed [&_h2]:mt-6! [&_h2]:mb-2! [&_h2]:text-lg! [&_h2]:leading-snug! [&_h2]:font-semibold! [&_h2]:tracking-normal! [&_h3]:text-base! [&_h3]:font-semibold!";

/** The announcement email of the saved draft, rendered as soon as the tab opens. */
const EmailPreview = ({
  kind,
  languageCode,
  revision,
}: {
  kind: LegalDocumentKind;
  languageCode: string;
  revision: number;
}) => {
  const t = useTranslations("admin.system.legal.review");
  const query = useQuery({
    queryFn: async () => {
      const result = await previewAdminLegalEmail(kind, languageCode);
      if (isAdminMutationError(result)) throw new Error(result.error.message);

      return result.data;
    },
    queryKey: [
      ...adminLegalQueryRoot,
      kind,
      "email-preview",
      revision,
      languageCode,
    ],
    retry: false,
    // The draft revision is in the key: the same revision renders the same email.
    staleTime: Infinity,
  });

  if (query.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-96 w-full rounded-lg" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2" role="alert">
        <p className="text-destructive text-sm">{t("email_error")}</p>
        <Button
          isLoading={query.isFetching}
          onClick={() => void query.refetch()}
          size="sm"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden="true" />
          {t("email_retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{query.data.subject}</p>
      {/* Sandboxed with no permissions: the email's markup cannot run scripts or navigate. */}
      <iframe
        className="h-96 w-full rounded-lg border bg-white"
        sandbox=""
        srcDoc={query.data.html}
        title={query.data.subject}
      />
    </div>
  );
};

type DraftTranslation = AdminLegalDraft["translations"][number];

/** What blocks announcing the draft. */
const DraftIssues = ({
  issues,
}: {
  issues: ReturnType<typeof legalDraftIssues>;
}) => {
  const t = useTranslations("admin.system.legal.review");
  const locale = useLocale();

  return (
    <Alert variant="warning">
      <AlertTitle>{t("issues_title")}</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 ps-4">
          {issues.map(issue => (
            <li key={`${issue.field}-${issue.languageCode}`}>
              {t(`issue.${issue.field}`, {
                language: languageName(issue.languageCode, locale),
              })}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
};

const DraftText = ({ translation }: { translation: DraftTranslation }) => (
  <article
    className="flex max-w-prose flex-col gap-4"
    lang={translation.languageCode}
  >
    <h3 className="text-xl font-semibold text-balance">{translation.title}</h3>
    {translation.summary ? (
      <p className="bg-muted/70 rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-line">
        {translation.summary}
      </p>
    ) : null}
    <RichTextContent
      className={PANEL_BODY}
      content={translation.body}
      zoomImages={false}
    />
  </article>
);

/** The version members see now, read once the preview opens. */
const useEffectiveVersion = (document: AdminLegalDocument, isOpen: boolean) =>
  useQuery({
    ...adminLegalVersionQueryOptions(
      document.kind,
      document.effective?.version ?? 0,
    ),
    enabled: isOpen && !!document.effective,
  });

/** What the draft changes against the effective version, in one language. */
const DraftChanges = ({
  effective,
  language,
  translation,
}: {
  effective: ReturnType<typeof useEffectiveVersion>;
  language: string;
  translation: DraftTranslation | undefined;
}) => {
  if (effective.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2">
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-2/3" />
      </div>
    );
  }
  if (effective.isError) {
    return (
      <LegalLoadError
        isLoading={effective.isFetching}
        onRetry={() => void effective.refetch()}
      />
    );
  }

  const effectiveTranslation = pickLegalTranslation(
    effective.data.translations,
    language,
    effective.data.defaultLanguageCode,
  )?.translation;

  return (
    <LegalDiff
      blocks={diffLegalDocuments(effectiveTranslation?.body, translation?.body)}
    />
  );
};

/**
 * "Preview": the last saved revision in a dialog, never the unsaved form - its
 * text per language, what changes against the effective version, and the
 * announcement email. Lists what blocks announcing it.
 */
export const LegalPreviewButton = ({
  defaultLanguageCode,
  document,
  draft,
}: {
  defaultLanguageCode: string;
  document: AdminLegalDocument;
  draft: AdminLegalDraft;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();
  const { hasDraft, issues, languages } = useSavedDraft({
    defaultLanguageCode,
    document,
    draft,
  });
  const [open, setOpen] = React.useState(false);
  const [language, setLanguage] = React.useState(
    languages.includes(locale) ? locale : (languages[0] ?? defaultLanguageCode),
  );
  const effective = useEffectiveVersion(document, open);
  const translation = pickLegalTranslation(
    draft.translations,
    language,
    defaultLanguageCode,
  )?.translation;

  return (
    <>
      <Button
        disabled={!hasDraft}
        onClick={() => {
          setOpen(true);
        }}
        variant="outline"
      >
        <EyeIcon aria-hidden="true" weight="duotone" />
        {t("editor.preview")}
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="flex max-h-[calc(100dvh-4rem)] flex-col gap-4 sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{t("editor.preview")}</DialogTitle>
            <DialogDescription>
              {t("review.desc", { revision: draft.revision })}
            </DialogDescription>
          </DialogHeader>
          {issues.length > 0 ? <DraftIssues issues={issues} /> : null}
          <Tabs className="min-h-0 gap-4" defaultValue="preview">
            <div className="flex flex-wrap items-center gap-3">
              <TabsList className="max-w-full overflow-x-auto">
                <TabsTrigger value="preview">{t("review.preview")}</TabsTrigger>
                <TabsTrigger value="compare">{t("review.changes")}</TabsTrigger>
                <TabsTrigger value="email">{t("review.email")}</TabsTrigger>
              </TabsList>
              {languages.length > 1 ? (
                <ToggleGroup
                  aria-label={t("language")}
                  className="ms-auto max-w-full flex-wrap"
                  onValueChange={next => {
                    const code = next[0];
                    if (code) setLanguage(code);
                  }}
                  size="sm"
                  value={[translation?.languageCode ?? language]}
                  variant="outline"
                >
                  {languages.map(code => (
                    <ToggleGroupItem key={code} value={code}>
                      {languageName(code, locale)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              ) : null}
            </div>
            <div className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain">
              <TabsPanels>
                <TabsContent value="preview">
                  {translation ? <DraftText translation={translation} /> : null}
                </TabsContent>
                <TabsContent value="compare">
                  {document.effective ? (
                    <DraftChanges
                      effective={effective}
                      language={language}
                      translation={translation}
                    />
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      {t("review.compare_none")}
                    </p>
                  )}
                </TabsContent>
                <TabsContent value="email">
                  <EmailPreview
                    kind={document.kind}
                    languageCode={
                      translation?.languageCode ?? defaultLanguageCode
                    }
                    revision={draft.revision}
                  />
                </TabsContent>
              </TabsPanels>
            </div>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
};

/** Why the draft can't be announced, or `null` when it can. */
const blockedReason = ({
  canEmail,
  draft,
  hasDraft,
  hasIssues,
  isDirty,
  t,
}: {
  canEmail: boolean;
  draft: AdminLegalDraft;
  hasDraft: boolean;
  hasIssues: boolean;
  /** Unsaved changes are saved and checked on click, so they block nothing. */
  isDirty: boolean;
  t: ReturnType<typeof useTranslations<"admin.system.legal">>;
}): null | string => {
  if (!canEmail) return t("announce.errors.EMAIL_UNAVAILABLE");
  if (isDirty) return null;
  if (!hasDraft) {
    return draft.announcedVersion === null
      ? t("announce.errors.NO_DRAFT")
      : t("review.no_changes", { version: draft.announcedVersion });
  }

  return hasIssues ? t("announce.errors.INCOMPLETE_TRANSLATIONS") : null;
};

/**
 * "Announce version N", or "Replace version N" while a version is still
 * upcoming. Unsaved changes are saved first; the saved draft is then checked
 * before the confirmation opens. Disabled, with the reason in a tooltip,
 * when there is nothing new to announce, or no email adapter is configured
 * for a new version.
 * Needs `legal:can_publish`. Render it inside the draft form.
 */
export const LegalAnnounceButton = ({
  defaultLanguageCode,
  document,
  draft,
  emailConfigured,
  onAnnounced,
  savedRevisionRef,
}: {
  defaultLanguageCode: string;
  document: AdminLegalDocument;
  draft: AdminLegalDraft;
  emailConfigured: boolean;
  onAnnounced: () => Promise<void> | void;
  /** The revision the form's last save made; a save that fails leaves it. */
  savedRevisionRef: React.RefObject<number>;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const queryClient = useQueryClient();
  const canPublish = useAdminPermission({
    module: "legal",
    permission: "can_publish",
    plugin: "@vitnode/core",
  });
  const { form } = useFormApi();
  const isDirty = useHasUnsavedLegalDraft();
  const { hasDraft, issues, nextVersion } = useSavedDraft({
    defaultLanguageCode,
    document,
    draft,
  });
  const [open, setOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  // The draft the confirmation announces: the one saved right before it opened.
  const [target, setTarget] = React.useState<AdminLegalDraft>(draft);
  if (!canPublish) return null;

  const reason = blockedReason({
    // Replacing can stay silent, so it needs no email adapter.
    canEmail: emailConfigured || !!document.upcoming,
    draft,
    hasDraft,
    hasIssues: issues.length > 0,
    isDirty,
    t,
  });
  const label = document.upcoming
    ? t("review.replace", { version: nextVersion })
    : t("review.announce", { version: nextVersion });

  const onClick = async () => {
    if (!isDirty) {
      setTarget(draft);
      setOpen(true);

      return;
    }
    setIsSaving(true);
    try {
      const before = savedRevisionRef.current;
      await form.handleSubmit();
      // A refused or invalid save; its own toast explains.
      if (savedRevisionRef.current === before) return;
      const saved = await queryClient.query(
        adminLegalDraftQueryOptions(document.kind),
      );
      if (
        legalDraftIssues(saved.translations, {
          defaultLanguageCode,
          kind: document.kind,
        }).length > 0
      ) {
        toast.error(t("announce.error_title"), {
          description: t("announce.errors.INCOMPLETE_TRANSLATIONS"),
        });

        return;
      }
      setTarget(saved);
      setOpen(true);
    } catch {
      toast.error(t("announce.error_title"), {
        description: t("announce.errors.unknown"),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const button = (
    <Button
      disabled={reason !== null}
      isLoading={isSaving}
      onClick={() => void onClick()}
    >
      <MegaphoneIcon aria-hidden="true" weight="duotone" />
      {label}
    </Button>
  );

  return (
    <>
      {reason === null ? (
        button
      ) : (
        <TooltipWithContent className="max-w-64 text-pretty" text={reason}>
          {/* A disabled button gets no pointer events; the wrapper keeps the tooltip reachable. */}
          <span
            className="inline-flex max-sm:w-full max-sm:*:w-full"
            tabIndex={0}
          >
            {button}
          </span>
        </TooltipWithContent>
      )}
      <LegalAnnounceDialog
        canEmail={emailConfigured}
        documentTitle={tKind(document.kind)}
        draftRevision={target.revision}
        effectiveAt={target.effectiveAt}
        kind={document.kind}
        languages={target.translations.map(item => item.languageCode)}
        nextVersion={nextVersion}
        onAnnounced={onAnnounced}
        onOpenChange={setOpen}
        open={open}
        replacing={document.upcoming}
        requiresAcceptance={
          document.kind === "terms" &&
          (target.termsAction === "require" || !document.effective)
        }
      />
    </>
  );
};
