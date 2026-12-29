import type { BrowseAnonymouslyPolicy } from "@vitnode/api/lib/user-presence";

import { EyeSlashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Switch } from "@/components/ui/switch";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { UpdatePrivacy } from "./privacy-update";

import { SettingsGroup, SettingsRow } from "../settings-group";

const LOCKED_REASON = {
  disallowed: "browseAnonymouslyDisallowed",
  forced: "browseAnonymouslyForced",
} as const;

export const PrivacySettings = ({
  hideOnlineStatus,
  onUpdate,
  policy,
}: {
  /** The member's own choice; the roles' `policy` can override it. */
  hideOnlineStatus: boolean;
  onUpdate: UpdatePrivacy;
  policy: BrowseAnonymouslyPolicy;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const tErrors = useTranslations("core.global.errors");
  const [saving, setSaving] = React.useState<boolean | null>(null);
  const labelId = React.useId();
  const descId = React.useId();
  const reasonId = React.useId();
  const lockedReason = policy === "allowed" ? null : t(LOCKED_REASON[policy]);
  const checked =
    policy === "forced" ||
    (policy === "allowed" && (saving ?? hideOnlineStatus));

  const control = (
    <Switch
      aria-describedby={lockedReason ? `${descId} ${reasonId}` : descId}
      aria-labelledby={labelId}
      checked={checked}
      className={lockedReason ? "pointer-events-none" : undefined}
      disabled={saving !== null || lockedReason !== null}
      onCheckedChange={async next => {
        setSaving(next);
        const result = await onUpdate({ hideOnlineStatus: next });
        setSaving(null);

        if (result.error) {
          toast.error(tErrors("title"), {
            description: tErrors("internal_server_error"),
          });

          return;
        }

        toast.success(
          t(next ? "browseAnonymouslyOn" : "browseAnonymouslyOff"),
          {
            description: t(
              next ? "browseAnonymouslyOnDesc" : "browseAnonymouslyOffDesc",
            ),
          },
        );
      }}
    />
  );

  return (
    <SettingsGroup section="visibility" title={t("privacyTitle")}>
      <SettingsRow
        description={t("browseAnonymouslyDesc")}
        descriptionId={descId}
        icon={EyeSlashIcon}
        label={t("browseAnonymously")}
        labelId={labelId}
      >
        {lockedReason ? (
          <>
            <span className="sr-only" id={reasonId}>
              {lockedReason}
            </span>
            {/* A disabled switch gets no pointer or focus events, so the
                wrapper is what opens the tooltip. */}
            <TooltipWithContent text={lockedReason}>
              <span
                className="inline-flex cursor-not-allowed"
                data-slot="browse-anonymously-locked"
                // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                {control}
              </span>
            </TooltipWithContent>
          </>
        ) : (
          control
        )}
      </SettingsRow>
    </SettingsGroup>
  );
};
