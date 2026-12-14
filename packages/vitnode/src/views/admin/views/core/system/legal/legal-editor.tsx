import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import { ADMIN_LEGAL_TAB_PATHS } from "@/tanstack/admin/legal/route-search";

import type { AdminLegalDraft, AdminLegalOverview } from "./legal-admin-query";
import type { LegalDraftSeed } from "./legal-draft-form";

import {
  adminLegalDraftQueryOptions,
  adminLegalQueryRoot,
  adminLegalVersionQueryOptions,
} from "./legal-admin-query";
import { LegalDraftForm } from "./legal-draft-form";
import { LegalAnnounceButton, LegalPreviewButton } from "./legal-review";
import { LegalStartFromButton } from "./legal-start-from";

const seedOf = (draft: AdminLegalDraft): LegalDraftSeed => ({
  effectiveAt: draft.effectiveAt,
  sourceVersion: draft.announcedVersion ?? draft.sourceVersion,
  termsAction: draft.termsAction,
  translations: draft.translations,
});

/**
 * AdminCP → System → Legal documents → one document, laid out like the blog
 * article editor: a language switch, Preview, Save draft and Announce in the
 * header; the text in the Document frame; the effective date, the acceptance
 * choice and "Start from" in the Publishing frame.
 */
export const LegalEditor = ({
  draft,
  kind,
  overview,
}: {
  draft: AdminLegalDraft;
  kind: LegalDocumentKind;
  overview: AdminLegalOverview;
}) => {
  const t = useTranslations("admin.system.legal");
  const tKind = useTranslations("core.legal.kind");
  const queryClient = useQueryClient();
  const router = useRouter();
  const document = overview.documents.find(item => item.kind === kind);
  const [seed, setSeed] = React.useState(() => seedOf(draft));
  const [formKey, setFormKey] = React.useState(0);
  const [revision, setRevision] = React.useState(draft.revision);
  const [isLoadingSource, setIsLoadingSource] = React.useState(false);
  if (!document) return null;

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: adminLegalQueryRoot });
    const fresh = await queryClient.query(adminLegalDraftQueryOptions(kind));
    setSeed(seedOf(fresh));
    setRevision(fresh.revision);
    setFormKey(key => key + 1);
  };

  const loadVersion = async (version: null | number) => {
    if (version === null) {
      setSeed({
        effectiveAt: null,
        sourceVersion: null,
        termsAction: "require",
        translations: [],
      });
      setFormKey(key => key + 1);

      return;
    }
    setIsLoadingSource(true);
    try {
      const detail = await queryClient.query(
        adminLegalVersionQueryOptions(kind, version),
      );
      setSeed({
        effectiveAt: null,
        sourceVersion: version,
        termsAction: detail.action,
        translations: detail.translations,
      });
      setFormKey(key => key + 1);
    } finally {
      setIsLoadingSource(false);
    }
  };

  const preview = (
    <LegalPreviewButton
      defaultLanguageCode={overview.defaultLanguageCode}
      document={document}
      draft={draft}
      key={draft.revision}
    />
  );

  const onAnnounced = async () => {
    await router.navigate({ to: ADMIN_LEGAL_TAB_PATHS[kind] });
  };

  return (
    <LegalDraftForm
      actions={preview}
      announce={
        <LegalAnnounceButton
          defaultLanguageCode={overview.defaultLanguageCode}
          document={document}
          draft={draft}
          emailConfigured={overview.emailConfigured}
          onAnnounced={onAnnounced}
        />
      }
      back={{ href: ADMIN_LEGAL_TAB_PATHS[kind], label: t("editor.back") }}
      defaultLanguageCode={overview.defaultLanguageCode}
      documentAction={
        <LegalStartFromButton
          currentVersion={seed.sourceVersion}
          document={document}
          isLoading={isLoadingSource}
          onLoad={version => void loadVersion(version)}
        />
      }
      key={formKey}
      kind={kind}
      onSaved={async (next, saved) => {
        setSeed(saved);
        setRevision(next);
        await queryClient.invalidateQueries({
          queryKey: adminLegalQueryRoot,
        });
      }}
      onStale={reload}
      revision={revision}
      seed={seed}
      stickyActions={preview}
      title={t("editor.title", { document: tKind(kind) })}
    />
  );
};
