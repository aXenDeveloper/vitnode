import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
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
import { LegalLoadedVersionContext } from "./legal-unsaved";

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
  const savedRevisionRef = React.useRef(draft.revision);
  const [isLoadedVersion, setIsLoadedVersion] = React.useState(false);
  const [isLoadingSource, setIsLoadingSource] = React.useState(false);
  if (!document) return null;

  const showSeed = (next: LegalDraftSeed, isLoaded: boolean) => {
    setSeed(next);
    setIsLoadedVersion(isLoaded);
    setFormKey(key => key + 1);
  };

  const reload = async () => {
    try {
      await queryClient.invalidateQueries({ queryKey: adminLegalQueryRoot });
      const fresh = await queryClient.query(adminLegalDraftQueryOptions(kind));
      setRevision(fresh.revision);
      showSeed(seedOf(fresh), false);
    } catch {
      toast.error(t("load_error.title"), {
        description: t("load_error.desc"),
      });
    }
  };

  const loadVersion = async (version: null | number) => {
    if (version === null) {
      showSeed(
        {
          effectiveAt: null,
          sourceVersion: null,
          termsAction: "require",
          translations: [],
        },
        true,
      );

      return;
    }
    setIsLoadingSource(true);
    try {
      const detail = await queryClient.query(
        adminLegalVersionQueryOptions(kind, version),
      );
      showSeed(
        {
          effectiveAt: null,
          sourceVersion: version,
          termsAction: detail.action,
          translations: detail.translations,
        },
        true,
      );
    } catch {
      toast.error(t("load_error.title"), {
        description: t("load_error.desc"),
      });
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
    <LegalLoadedVersionContext value={isLoadedVersion}>
      <LegalDraftForm
        actions={preview}
        announce={
          <LegalAnnounceButton
            defaultLanguageCode={overview.defaultLanguageCode}
            document={document}
            draft={draft}
            emailConfigured={overview.emailConfigured}
            onAnnounced={onAnnounced}
            savedRevisionRef={savedRevisionRef}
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
          savedRevisionRef.current = next;
          setIsLoadedVersion(false);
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
    </LegalLoadedVersionContext>
  );
};
