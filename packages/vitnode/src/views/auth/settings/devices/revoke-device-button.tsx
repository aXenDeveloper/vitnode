import { MonitorIcon, SignOutIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { RevokeDevice } from "./devices-revoke";

import { settingsSectionId } from "../settings-group";

export const RevokeDeviceButton = ({
  browser,
  deviceNameId,
  onRevoke,
  os,
  publicId,
  withLabel = false,
}: {
  browser: string;
  /** Id of the element naming the device, so each button says which one it signs out. */
  deviceNameId: string;
  onRevoke: RevokeDevice;
  os: string;
  publicId: string;
  /** Spell the action out where the row has room for it. */
  withLabel?: boolean;
}) => {
  const t = useTranslations("core.auth.settings.devices.revoke");
  const tGlobal = useTranslations("core.global.errors");
  const revoked = React.useRef(false);

  const dialog = (trigger: React.ReactElement) => (
    <ConfirmActionAlertDialog
      description={t("desc")}
      // The row and its button are gone after a sign-out, so focus the list.
      finalFocus={() =>
        revoked.current
          ? document.getElementById(settingsSectionId("other-devices"))
          : true
      }
      icon={<MonitorIcon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        const result = await onRevoke({ publicId });

        if (result.error) {
          toast.error(tGlobal("title"), {
            description: tGlobal("internal_server_error"),
          });

          return;
        }

        revoked.current = true;
        toast.success(t("success"), {
          description: t("success_desc", { browser, os }),
        });
        onClose();
      }}
      textSubmit={t("confirm")}
      title={t("title", { browser, os })}
    >
      {trigger}
    </ConfirmActionAlertDialog>
  );

  if (withLabel) {
    return dialog(
      <Button aria-describedby={deviceNameId} size="sm" variant="outline">
        <SignOutIcon aria-hidden />
        {t("action")}
      </Button>,
    );
  }

  return (
    <TooltipProvider>
      <Tooltip>
        {dialog(
          <TooltipTrigger
            render={
              <Button
                aria-describedby={deviceNameId}
                aria-label={t("action")}
                className="relative after:absolute after:-inset-1.5"
                size="icon-sm"
                variant="destructive"
              >
                <SignOutIcon aria-hidden />
              </Button>
            }
          />,
        )}
        <TooltipContent>{t("action")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
