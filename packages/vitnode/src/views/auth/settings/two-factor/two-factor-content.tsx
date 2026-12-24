import {
  ArrowsClockwiseIcon,
  DeviceMobileIcon,
  ShieldCheckIcon,
  ShieldSlashIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

import type { AuthenticatorSecret } from "./authenticator-app";
import type {
  TwoFactorChangeConfirmResult,
  TwoFactorChangeResult,
  TwoFactorCodesResult,
  TwoFactorDisableResult,
  TwoFactorEnableResult,
  TwoFactorLocked,
  TwoFactorSetupResult,
  TwoFactorStatus,
} from "./two-factor-query";

import { SettingsGroup, SettingsRow } from "../settings-group";
import { ChangeAppDialogContent } from "./change-app-dialog";
import {
  RecoveryCodesDialogContent,
  TwoFactorDisableDialogContent,
} from "./manage-dialogs";
import { TwoFactorSetupDialogContent } from "./setup-dialog";

/** The calls the card makes; the defaults live in `two-factor-query.ts`. */
export interface TwoFactorActions {
  confirmChange: (body: {
    code: string;
  }) => Promise<TwoFactorChangeConfirmResult>;
  disable: (body: {
    code: string;
    password?: string;
  }) => Promise<TwoFactorDisableResult>;
  enable: (body: { code: string }) => Promise<TwoFactorEnableResult>;
  regenerate: (body: {
    code: string;
  }) => Promise<TwoFactorCodesResult | TwoFactorLocked>;
  setup: (body: { password?: string }) => Promise<TwoFactorSetupResult>;
  startChange: () => Promise<TwoFactorChangeResult>;
}

type OpenDialog =
  | (AuthenticatorSecret & { kind: "change" })
  | { kind: "disable" | "regenerate" | "setup" };

/**
 * Settings → Security → Authenticator app: whether two-factor sign-in is on,
 * and the buttons to set it up, move it to another app, replace the recovery
 * codes or turn it off (unless a role or the site requires it).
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
  const tErrors = useTranslations("core.global.errors");
  const format = useFormatter();
  const [open, setOpen] = React.useState(false);
  // Outlives `open` so the content stays mounted for the closing animation.
  const [dialog, setDialog] = React.useState<null | OpenDialog>(null);
  const [isStartingChange, setIsStartingChange] = React.useState(false);
  const enabledAt = status.enabledAt ? new Date(status.enabledAt) : null;
  const show = (next: OpenDialog) => {
    setDialog(next);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
  };
  // Opens only with the secret in hand: the API may ask to confirm who it is
  // first, and two dialogs would end up on top of each other.
  const startChange = async () => {
    setIsStartingChange(true);
    const result = await actions.startChange().finally(() => {
      setIsStartingChange(false);
    });

    if (result.ok) {
      show({ kind: "change", secret: result.secret, uri: result.uri });

      return;
    }
    if (result.error === "cancelled") return;

    const isNotEnabled = result.error === "not_enabled";
    toast.error(
      isNotEnabled ? t("change.not_enabled_title") : tErrors("title"),
      {
        description: isNotEnabled
          ? t("change.not_enabled")
          : tErrors("internal_server_error"),
      },
    );
    if (isNotEnabled) await onChanged();
  };

  return (
    <>
      <SettingsGroup
        description={t(status.passkeysSkipCode ? "desc" : "desc_passkeys_too")}
        section="two-factor"
        title={t("title")}
      >
        <SettingsRow
          // Three buttons need a wider card before they fit beside the text.
          className={
            enabledAt
              ? "@lg:flex-col @lg:items-start @2xl:flex-row @2xl:items-center"
              : undefined
          }
          description={
            <>
              <p>
                {enabledAt
                  ? t("on_since", {
                      date: format.dateTime(enabledAt, { dateStyle: "medium" }),
                      count: status.recoveryCodesLeft,
                    })
                  : t("off_desc")}
              </p>
              {status.required ? <p>{t("required")}</p> : null}
            </>
          }
          icon={DeviceMobileIcon}
          label={
            <>
              {t("app")}
              <Badge variant={enabledAt ? "success" : "secondary"}>
                {enabledAt ? t("on") : t("off")}
              </Badge>
            </>
          }
          stacked
        >
          {enabledAt ? (
            <>
              <Button
                className="@max-sm:w-full"
                disabled={isStartingChange}
                onClick={() => {
                  show({ kind: "regenerate" });
                }}
                size="sm"
                variant="outline"
              >
                <ArrowsClockwiseIcon aria-hidden="true" />
                {t("regenerate.button")}
              </Button>
              <Button
                className="@max-sm:grow"
                isLoading={isStartingChange}
                onClick={() => {
                  void startChange();
                }}
                size="sm"
                variant="outline"
              >
                <DeviceMobileIcon aria-hidden="true" weight="duotone" />
                {t("change.button")}
              </Button>
              {status.required ? null : (
                <Button
                  className="@max-sm:grow"
                  disabled={isStartingChange}
                  onClick={() => {
                    show({ kind: "disable" });
                  }}
                  size="sm"
                  variant="destructive"
                >
                  <ShieldSlashIcon aria-hidden="true" weight="duotone" />
                  {t("disable.button")}
                </Button>
              )}
            </>
          ) : (
            <Button
              onClick={() => {
                show({ kind: "setup" });
              }}
              size="sm"
            >
              <ShieldCheckIcon aria-hidden="true" weight="duotone" />
              {t("setup.button")}
            </Button>
          )}
        </SettingsRow>
      </SettingsGroup>

      <Dialog
        onOpenChange={next => {
          if (!next) close();
        }}
        onOpenChangeComplete={next => {
          if (!next) setDialog(null);
        }}
        open={open}
      >
        {dialog?.kind === "setup" ? (
          <TwoFactorSetupDialogContent
            actions={actions}
            hasPassword={status.hasPassword}
            onClose={close}
            onEnabled={onChanged}
          />
        ) : null}
        {dialog?.kind === "change" ? (
          <ChangeAppDialogContent
            key={dialog.secret}
            onChanged={onChanged}
            onClose={close}
            onConfirm={actions.confirmChange}
            secret={dialog.secret}
            uri={dialog.uri}
          />
        ) : null}
        {dialog?.kind === "disable" ? (
          <TwoFactorDisableDialogContent
            hasPassword={status.hasPassword}
            onDisable={actions.disable}
            onDone={async () => {
              close();
              await onChanged();
            }}
          />
        ) : null}
        {dialog?.kind === "regenerate" ? (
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
