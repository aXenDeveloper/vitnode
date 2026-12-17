import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import type { ApplySsoImport } from "./sso-connections-mutations";
import type {
  SsoConnectionProvider,
  SsoImportPreviewApi,
} from "./sso-connections-query";

import { AuthCard } from "../../auth-card";
import { AuthDialogHeader } from "../../auth-dialog-header";
import { normalizeSSOProviders } from "../../sso/providers";
import { SsoProviderMark } from "./sso-provider-badge";

const ImportPreviewForm = React.lazy(async () =>
  import("./import-preview-form").then(module => ({
    default: module.ImportPreviewForm,
  })),
);

const ImportPreviewSkeleton = ({
  fields,
  label,
}: {
  fields: SsoConnectionProvider["profileFields"];
  label: string;
}) => (
  <div aria-busy="true" className="flex flex-col gap-4" role="status">
    <span className="sr-only">{label}</span>
    {fields.map(field => (
      <Skeleton
        className={field === "avatar" ? "h-32 w-full" : "h-20 w-full"}
        key={field}
      />
    ))}
    <Skeleton className="h-10 w-full" />
    <Skeleton className="h-9 w-full" />
  </div>
);

export const ImportPreviewDialog = ({
  currentAvatarUrl,
  onApply,
  onClose,
  open,
  preview,
  providerId,
  providers,
}: {
  currentAvatarUrl: null | string;
  onApply: ApplySsoImport;
  onClose: () => void;
  /** `false` while it animates closed; keep it mounted until then. */
  open: boolean;
  preview: null | SsoImportPreviewApi | undefined;
  providerId: string;
  providers: SsoConnectionProvider[];
}) => {
  const t = useTranslations("core.auth.settings.sso");
  const tGlobal = useTranslations("core.global");
  const provider = providers.find(item => item.id === providerId);
  const providerName = provider?.name ?? providerId;
  const [view] = normalizeSSOProviders([provider]);
  const skeleton = (
    <ImportPreviewSkeleton
      fields={
        preview?.fields.map(({ field }) => field) ??
        provider?.profileFields ??
        []
      }
      label={t("preview.loading")}
    />
  );

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={open}
    >
      <DialogContent framed>
        <AuthCard
          footer={
            <Button onClick={onClose} size="sm" type="button" variant="link">
              {preview ? t("preview.discard") : tGlobal("close")}
            </Button>
          }
          form={
            <>
              <AuthDialogHeader
                description={
                  preview === null
                    ? t("errors.preview_not_found.desc")
                    : t("preview.desc")
                }
                icon={
                  <SsoProviderMark
                    heading
                    provider={view ?? { id: providerId, name: providerName }}
                  />
                }
                title={
                  preview === null
                    ? t("errors.preview_not_found.title")
                    : t("preview.title", { provider: providerName })
                }
              />
              {preview === undefined ? skeleton : null}
              {preview ? (
                <React.Suspense fallback={skeleton}>
                  <ImportPreviewForm
                    currentAvatarUrl={currentAvatarUrl}
                    onApply={onApply}
                    onClose={onClose}
                    preview={preview}
                    providerId={providerId}
                    providerName={providerName}
                    providers={providers}
                  />
                </React.Suspense>
              ) : null}
            </>
          }
        />
      </DialogContent>
    </Dialog>
  );
};
