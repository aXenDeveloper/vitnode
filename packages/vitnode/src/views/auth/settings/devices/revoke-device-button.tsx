import { MonitorIcon, SignOutIcon } from "@phosphor-icons/react/ssr";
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

export const RevokeDeviceButton = ({
  browser,
  deviceNameId,
  onRevoke,
  os,
  publicId,
}: {
  browser: string;
  /** Id of the element naming the device, so each button says which one it signs out. */
  deviceNameId: string;
  onRevoke: RevokeDevice;
  os: string;
  publicId: string;
}) => {
  const t = useTranslations("core.auth.settings.devices.revoke");
  const tGlobal = useTranslations("core.global.errors");

  return (
    <TooltipProvider>
      <Tooltip>
        <ConfirmActionAlertDialog
          description={t("desc")}
          icon={<MonitorIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            const result = await onRevoke({ publicId });

            if (result.error) {
              toast.error(tGlobal("title"), {
                description: tGlobal("internal_server_error"),
              });

              return;
            }

            toast.success(t("success"), {
              description: t("success_desc", { browser, os }),
            });
            onClose();
          }}
          textSubmit={t("confirm")}
          title={t("title", { browser, os })}
        >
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
          />
        </ConfirmActionAlertDialog>

        <TooltipContent>{t("action")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
