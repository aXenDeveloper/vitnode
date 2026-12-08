import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { FileInputIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { PageTitle } from "@/components/ui/page-title";

import type { AdminLegalDraft, AdminLegalOverview } from "./legal-admin-query";
import type { LegalDraftSeed } from "./legal-draft-form";

import {
  adminLegalDraftQueryOptions,
  adminLegalQueryRoot,
  adminLegalVersionQueryOptions,
} from "./legal-admin-query";
import { LegalDraftForm } from "./legal-draft-form";
import { LegalReview } from "./legal-review";

export const ADMIN_LEGAL_PATH = "/admin/core/system/legal";

const seedOf = (draft: AdminLegalDraft): LegalDraftSeed => ({
  effectiveAt: draft.effectiveAt,
  sourceVersion: draft.announcedVersion ?? draft.sourceVersion,
  termsAction: draft.termsAction,
  translations: draft.translations,
});

/**
 * AdminCP → System → Legal documents → one document: start the draft from an
 * announced version (or keep the saved one), edit it per language, then
 * review the saved revision and announce it.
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
  const [source, setSource] = React.useState("");
  const [isLoadingSource, setIsLoadingSource] = React.useState(false);
  if (!document) return null;

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: adminLegalQueryRoot });
    const fresh = await queryClient.query(adminLegalDraftQueryOptions(kind));
    setSeed(seedOf(fresh));
    setRevision(fresh.revision);
    setFormKey(key => key + 1);
  };

  const loadSource = async () => {
    const version = Number(source);
    if (!Number.isInteger(version) || version < 1) {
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

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        back={{ href: ADMIN_LEGAL_PATH, label: t("editor.back") }}
        desc={t("editor.desc")}
        h1={t("editor.title", { document: tKind(kind) })}
      />

      {document.versions.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor={`legal-source-${kind}`}>
              {t("editor.start_from")}
            </Label>
            <NativeSelect
              className="w-full sm:w-72"
              id={`legal-source-${kind}`}
              onChange={event => {
                setSource(event.target.value);
              }}
              size="sm"
              value={source}
            >
              <NativeSelectOption value="">
                {t("editor.start_blank")}
              </NativeSelectOption>
              {document.versions.map(item => (
                <NativeSelectOption
                  key={item.version}
                  value={String(item.version)}
                >
                  {t("editor.start_version", { version: item.version })} -{" "}
                  {item.title}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <p className="text-muted-foreground text-xs">
              {t("editor.start_confirm")}
            </p>
          </div>
          <Button
            isLoading={isLoadingSource}
            onClick={() => void loadSource()}
            size="sm"
            variant="outline"
          >
            <FileInputIcon aria-hidden="true" />
            {t("editor.start_apply")}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <LegalDraftForm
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
        />
        <LegalReview
          defaultLanguageCode={overview.defaultLanguageCode}
          document={document}
          draft={draft}
          emailConfigured={overview.emailConfigured}
          key={draft.revision}
          onAnnounced={async () => {
            await router.navigate({ to: ADMIN_LEGAL_PATH });
          }}
        />
      </div>
    </div>
  );
};
