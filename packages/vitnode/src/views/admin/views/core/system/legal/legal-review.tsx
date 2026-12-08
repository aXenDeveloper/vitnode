import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQuery } from "@tanstack/react-query";
import {
  diffLegalDocuments,
  legalDraftIssues,
  pickLegalTranslation,
} from "@vitnode/api/lib/legal";
import { MailIcon, MegaphoneIcon } from "lucide-react";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "@/components/ui/tabs";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { isAdminMutationError } from "@/views/admin/views/core/shared/admin-mutation";
import { languageName } from "@/views/legal/format";
import { LegalDiff } from "@/views/legal/legal-diff";

import type { AdminLegalDocument, AdminLegalDraft } from "./legal-admin-query";

import {
  adminLegalVersionQueryOptions,
  previewAdminLegalEmail,
} from "./legal-admin-query";
import { LegalAnnounceDialog } from "./legal-announce-dialog";

const LanguagePicker = ({
  id,
  languages,
  onChange,
  value,
}: {
  id: string;
  languages: readonly string[];
  onChange: (value: string) => void;
  value: string;
}) => {
  const t = useTranslations("admin.system.legal");
  const locale = useLocale();

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{t("language")}</Label>
      <NativeSelect
        className="w-full sm:w-56"
        id={id}
        onChange={event => {
          onChange(event.target.value);
        }}
        size="sm"
        value={value}
      >
        {languages.map(code => (
          <NativeSelectOption key={code} value={code}>
            {languageName(code, locale)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
};

const EmailPreview = ({
  kind,
  languageCode,
}: {
  kind: LegalDocumentKind;
  languageCode: string;
}) => {
  const t = useTranslations("admin.system.legal.review");
  const [state, setState] = React.useState<
    "error" | "loading" | null | { html: string; subject: string }
  >(null);

  const render = async () => {
    setState("loading");
    const result = await previewAdminLegalEmail(kind, languageCode);
    setState(isAdminMutationError(result) ? "error" : result.data);
  };

  return (
    <div className="flex flex-col gap-3">
      <span>
        <Button
          isLoading={state === "loading"}
          onClick={() => void render()}
          size="sm"
          variant="outline"
        >
          <MailIcon aria-hidden="true" />
          {t("email_load")}
        </Button>
      </span>
      {state === "error" ? (
        <p className="text-destructive text-sm" role="alert">
          {t("email_error")}
        </p>
      ) : null}
      {state !== null && typeof state === "object" ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{state.subject}</p>
          {/* Sandboxed with no permissions: the email's markup cannot run scripts or navigate. */}
          <iframe
            className="h-96 w-full rounded-lg border bg-white"
            sandbox=""
            srcDoc={state.html}
            title={state.subject}
          />
        </div>
      ) : null}
    </div>
  );
};

/**
 * Review of the last saved draft revision - never the unsaved form: issues
 * that block announcing, a preview per language, the comparison against the
 * effective version and the email members will get. Announcing confirms that
 * exact revision.
 */
export const LegalReview = ({
  defaultLanguageCode,
  document,
  draft,
  emailConfigured,
  onAnnounced,
}: {
  defaultLanguageCode: string;
  document: AdminLegalDocument;
  draft: AdminLegalDraft;
  emailConfigured: boolean;
  onAnnounced: () => Promise<void> | void;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const locale = useLocale();
  const canPublish = useAdminPermission({
    module: "legal",
    permission: "can_publish",
    plugin: "@vitnode/core",
  });
  const { kind } = document;
  const languages = draft.translations.map(item => item.languageCode);
  const [language, setLanguage] = React.useState(
    languages.includes(locale) ? locale : (languages[0] ?? defaultLanguageCode),
  );
  const [announcing, setAnnouncing] = React.useState(false);
  const effective = useQuery({
    ...adminLegalVersionQueryOptions(kind, document.effective?.version ?? 0),
    enabled: !!document.effective,
  });

  if (draft.revision === 0 || draft.translations.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("review.title")}</CardTitle>
          <CardDescription>{t("review.nothing")}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const issues = legalDraftIssues(draft.translations, {
    defaultLanguageCode,
    kind,
  });
  const translation = pickLegalTranslation(
    draft.translations,
    language,
    defaultLanguageCode,
  )?.translation;
  const effectiveTranslation = effective.data
    ? pickLegalTranslation(
        effective.data.translations,
        language,
        effective.data.defaultLanguageCode,
      )?.translation
    : undefined;
  const nextVersion =
    Math.max(0, ...document.versions.map(item => item.version)) + 1;
  const blocked =
    issues.length > 0 ||
    !emailConfigured ||
    !!document.upcoming ||
    draft.announcedVersion !== null;
  const requiresAcceptance =
    kind === "terms" &&
    (draft.termsAction === "require" || !document.effective);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("review.title")}</CardTitle>
        <CardDescription>
          {t("review.desc", { revision: draft.revision })} {t("editor.unsaved")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {issues.length > 0 ? (
          <Alert variant="warning">
            <AlertTitle>{t("review.issues_title")}</AlertTitle>
            <AlertDescription>
              <ul className="flex list-disc flex-col gap-1 ps-4">
                {issues.map(issue => (
                  <li key={`${issue.field}-${issue.languageCode}`}>
                    {t(`review.issue.${issue.field}`, {
                      language: languageName(issue.languageCode, locale),
                    })}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        {document.upcoming ? (
          <Alert variant="info">
            <AlertDescription>
              {t("announce.errors.UPCOMING_RELEASE_EXISTS")}
            </AlertDescription>
          </Alert>
        ) : null}

        <LanguagePicker
          id={`legal-review-language-${kind}`}
          languages={languages}
          onChange={setLanguage}
          value={translation?.languageCode ?? language}
        />

        <Tabs className="gap-4" defaultValue="preview">
          <TabsList>
            <TabsTrigger value="preview">{t("review.preview")}</TabsTrigger>
            <TabsTrigger value="compare">{t("review.compare")}</TabsTrigger>
            <TabsTrigger value="email">{t("review.email")}</TabsTrigger>
          </TabsList>
          <TabsPanels>
            <TabsContent value="preview">
              {translation ? (
                <article
                  className="flex flex-col gap-3"
                  lang={translation.languageCode}
                >
                  <h3 className="text-xl font-semibold text-balance">
                    {translation.title}
                  </h3>
                  {translation.summary ? (
                    <p className="bg-muted rounded-lg p-3 text-sm leading-relaxed whitespace-pre-line">
                      {translation.summary}
                    </p>
                  ) : null}
                  <RichTextContent
                    className="leading-relaxed"
                    content={translation.body}
                    zoomImages={false}
                  />
                </article>
              ) : null}
            </TabsContent>
            <TabsContent value="compare">
              {!document.effective ? (
                <p className="text-muted-foreground text-sm">
                  {t("review.compare_none")}
                </p>
              ) : effective.isPending ? (
                <div aria-busy="true" className="flex flex-col gap-2">
                  <Skeleton className="h-6 w-full" />
                  <Skeleton className="h-6 w-2/3" />
                </div>
              ) : (
                <LegalDiff
                  blocks={diffLegalDocuments(
                    effectiveTranslation?.body,
                    translation?.body,
                  )}
                />
              )}
            </TabsContent>
            <TabsContent value="email">
              <EmailPreview
                kind={kind}
                languageCode={translation?.languageCode ?? defaultLanguageCode}
              />
            </TabsContent>
          </TabsPanels>
        </Tabs>

        {canPublish ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            <span>
              <Button
                disabled={blocked}
                onClick={() => {
                  setAnnouncing(true);
                }}
              >
                <MegaphoneIcon aria-hidden="true" />
                {t("review.announce", { version: nextVersion })}
              </Button>
            </span>
            {emailConfigured ? null : (
              <p className="text-muted-foreground text-sm">
                {t("no_email_desc")}
              </p>
            )}
          </div>
        ) : null}
        <LegalAnnounceDialog
          documentTitle={tKind(kind)}
          draftRevision={draft.revision}
          effectiveAt={draft.effectiveAt}
          kind={kind}
          languages={languages}
          nextVersion={nextVersion}
          onAnnounced={onAnnounced}
          onOpenChange={setAnnouncing}
          open={announcing}
          requiresAcceptance={requiresAcceptance}
        />
      </CardContent>
    </Card>
  );
};
