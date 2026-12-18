import { KeyIcon, PencilIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { DeletePasskey, RenamePasskey } from "./passkeys-mutations";
import type { Passkey } from "./passkeys-query";

import { SettingsFacts, SettingsRow } from "../settings-group";
import { DeletePasskeyButton } from "./delete-passkey-button";

const PasskeyNameEditor = React.lazy(async () =>
  import("./passkey-name-editor").then(module => ({
    default: module.PasskeyNameEditor,
  })),
);

const PasskeyNameEditorSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-3 py-4">
    <Skeleton className="h-14 w-full rounded-md" />
    <div className="flex justify-end gap-2">
      <Skeleton className="h-9 w-20 rounded-md" />
      <Skeleton className="h-9 w-20 rounded-md" />
    </div>
  </div>
);

export const PasskeyItem = ({
  isPasswordEnabled,
  onDelete,
  onRename,
  passkey,
}: {
  isPasswordEnabled: boolean;
  onDelete: DeletePasskey;
  onRename: RenamePasskey;
  passkey: Passkey;
}) => {
  const t = useTranslations("core.auth.settings.passkeys");
  const [isEditing, setIsEditing] = React.useState(false);
  const renameButtonRef = React.useRef<HTMLButtonElement>(null);

  if (isEditing) {
    return (
      <li>
        <React.Suspense fallback={<PasskeyNameEditorSkeleton />}>
          <PasskeyNameEditor
            id={passkey.id}
            name={passkey.name}
            onClose={() => {
              setIsEditing(false);
              requestAnimationFrame(() => renameButtonRef.current?.focus());
            }}
            onRename={onRename}
          />
        </React.Suspense>
      </li>
    );
  }

  const storage = passkey.backedUp
    ? t("synced")
    : passkey.deviceType === "singleDevice"
      ? t("device_bound")
      : null;

  return (
    <SettingsRow
      description={
        <SettingsFacts
          facts={[
            {
              label: t("added"),
              value: <DateFormat date={passkey.createdAt} />,
            },
            {
              hideLabel: !passkey.lastUsedAt,
              label: t("last_used"),
              value: passkey.lastUsedAt ? (
                <DateFormat date={passkey.lastUsedAt} />
              ) : (
                t("never_used")
              ),
            },
          ]}
        />
      }
      icon={KeyIcon}
      label={
        <>
          {passkey.name}
          {storage ? <Badge variant="secondary">{storage}</Badge> : null}
        </>
      }
    >
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={t("rename.action")}
                className="relative after:absolute after:-inset-1.5"
                onClick={() => {
                  setIsEditing(true);
                }}
                ref={renameButtonRef}
                size="icon-sm"
                variant="ghost"
              >
                <PencilIcon aria-hidden weight="duotone" />
              </Button>
            }
          />
          <TooltipContent>{t("rename.action")}</TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <DeletePasskeyButton
        id={passkey.id}
        isPasswordEnabled={isPasswordEnabled}
        name={passkey.name}
        onDelete={onDelete}
      />
    </SettingsRow>
  );
};
