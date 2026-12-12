import { cn } from "cn";
import {
  RefreshCwIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  SmartphoneIcon,
} from "lucide-react";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

import type {
  TwoFactorCodesResult,
  TwoFactorDisableResult,
  TwoFactorSetupResult,
  TwoFactorStatus,
} from "./two-factor-query";

import { SETTINGS_ROW, SettingsGroup } from "../settings-group";
import {
  RecoveryCodesDialogContent,
  TwoFactorDisableDialogContent,
} from "./manage-dialogs";
import { TwoFactorSetupDialogContent } from "./setup-dialog";

/** The calls the card makes; the defaults live in `two-factor-query.ts`. */
export interface TwoFactorActions {
  disable: (body: {
    code: string;
    password?: string;
  }) => Promise<TwoFactorDisableResult>;
  enable: (body: { code: string }) => Promise<TwoFactorCodesResult>;
  regenerate: (body: { code: string }) => Promise<TwoFactorCodesResult>;
  setup: (body: { password?: string }) => Promise<TwoFactorSetupResult>;
}

type OpenDialog = "disable" | "regenerate" | "setup" | null;

/**
 * Settings → Security → Authenticator app: whether two-factor sign-in is on,
 * and the buttons to set it up, replace the recovery codes or turn it off.
 */
export const TwoFactorContent = ({
  actions,
  onChanged,
  status,
}: {
  actions: TwoFactorActions;
  /** Refreshes `status` after a change. */
  onChanged: () => Promise<void>;
  status: TwoFactorStatus;
}) => {
  const t = useTranslations("core.auth.settings.two_factor");
  const format = useFormatter();
  const [open, setOpen] = React.useState<OpenDialog>(null);
  const enabledAt = status.enabledAt ? new Date(status.enabledAt) : null;
  const close = () => {
    setOpen(null);
  };

  return (
    <>
      <SettingsGroup description={t("desc")} title={t("title")}>
        <li className={cn(SETTINGS_ROW, "flex-wrap sm:flex-nowrap")}>
          <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg">
            <SmartphoneIcon aria-hidden="true" className="size-4" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-foreground flex items-center gap-2 text-sm font-medium">
              {t("app")}
              <Badge variant={enabledAt ? "success" : "secondary"}>
                {enabledAt ? t("on") : t("off")}
              </Badge>
            </span>
            <span className="text-muted-foreground text-sm leading-relaxed">
              {enabledAt
                ? t("on_since", {
                    date: format.dateTime(enabledAt, { dateStyle: "medium" }),
                    count: status.recoveryCodesLeft,
                  })
                : t("off_desc")}
            </span>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {enabledAt ? (
              <>
                <Button
                  onClick={() => {
                    setOpen("regenerate");
                  }}
                  size="sm"
                  variant="outline"
                >
                  <RefreshCwIcon aria-hidden="true" />
                  {t("regenerate.button")}
                </Button>
                <Button
                  onClick={() => {
                    setOpen("disable");
                  }}
                  size="sm"
                  variant="destructive"
                >
                  <ShieldOffIcon aria-hidden="true" />
                  {t("disable.button")}
                </Button>
              </>
            ) : (
              <Button
                onClick={() => {
                  setOpen("setup");
                }}
                size="sm"
              >
                <ShieldCheckIcon aria-hidden="true" />
                {t("setup.button")}
              </Button>
            )}
          </div>
        </li>
      </SettingsGroup>

      <Dialog
        onOpenChange={next => {
          if (!next) close();
        }}
        open={open !== null}
      >
        {open === "setup" ? (
          <TwoFactorSetupDialogContent
            actions={actions}
            hasPassword={status.hasPassword}
            onClose={close}
            onEnabled={onChanged}
          />
        ) : null}
        {open === "disable" ? (
          <TwoFactorDisableDialogContent
            hasPassword={status.hasPassword}
            onDisable={actions.disable}
            onDisabled={async () => {
              close();
              await onChanged();
            }}
          />
        ) : null}
        {open === "regenerate" ? (
          <RecoveryCodesDialogContent
            onClose={close}
            onRegenerate={actions.regenerate}
            onRegenerated={onChanged}
          />
        ) : null}
      </Dialog>
    </>
  );
};
