import type { SsoProfileField } from "@vitnode/api/lib/shared/sso-profile";

import { DownloadIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import type { SSOProvider } from "../../sso/providers";
import type { StartSsoConnection } from "./sso-connections-mutations";

import { AuthCard } from "../../auth-card";
import { AuthDialogHeader } from "../../auth-dialog-header";
import { SsoProviderMark } from "./sso-provider-badge";

const ImportFieldsForm = React.lazy(async () =>
  import("./import-fields-form").then(module => ({
    default: module.ImportFieldsForm,
  })),
);

const ImportFieldsFormSkeleton = ({
  fields,
}: {
  fields: SsoProfileField[];
}) => (
  <div aria-busy="true" className="flex flex-col gap-4">
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-32" />
      {fields.map(field => (
        <Skeleton className="h-20 w-full" key={field} />
      ))}
    </div>
    <Skeleton className="h-6 w-full" />
    <Skeleton className="h-9 w-full" />
  </div>
);

export const ImportSsoButton = ({
  fields,
  onStart,
  provider,
}: {
  fields: SsoProfileField[];
  onStart: StartSsoConnection;
  provider: SSOProvider;
}) => {
  const { id: providerId, name: providerName } = provider;
  const t = useTranslations("core.auth.settings.sso");
  const hasAvatar = fields.includes("avatar");
  const hasName = fields.includes("firstName") || fields.includes("lastName");
  const action = t(
    hasAvatar && hasName
      ? "import.action_all"
      : hasAvatar
        ? "import.action_avatar"
        : "import.action_name",
  );

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            aria-label={t("import.aria", { action, provider: providerName })}
            size="sm"
            variant="ghost"
          />
        }
      >
        <DownloadIcon aria-hidden="true" weight="duotone" />
        {action}
      </DialogTrigger>

      <DialogContent framed>
        <AuthCard
          footer={<DialogCancel />}
          form={
            <>
              <AuthDialogHeader
                description={t("import.desc", { provider: providerName })}
                icon={<SsoProviderMark heading provider={provider} />}
                title={t("import.title", { provider: providerName })}
              />
              <React.Suspense
                fallback={<ImportFieldsFormSkeleton fields={fields} />}
              >
                <ImportFieldsForm
                  fields={fields}
                  onStart={onStart}
                  providerId={providerId}
                  providerName={providerName}
                />
              </React.Suspense>
            </>
          }
        />
      </DialogContent>
    </Dialog>
  );
};
