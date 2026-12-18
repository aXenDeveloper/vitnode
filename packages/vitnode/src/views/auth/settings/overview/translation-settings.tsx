import { TranslateIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Switch } from "@/components/ui/switch";

import { SettingsGroup, SettingsRow } from "../settings-group";

/** Saves the member's choice; resolves `false` when it was not saved. */
export type UpdateAutoTranslate = (auto: boolean) => Promise<boolean>;

/**
 * The member's "Automatically translate content" switch. Off shows every post
 * as written; the Translate button under each post still works.
 */
export const TranslationSettings = ({
  auto,
  onUpdate,
}: {
  auto: boolean;
  onUpdate: UpdateAutoTranslate;
}) => {
  const t = useTranslations("core.auth.settings.overview");
  const tErrors = useTranslations("core.global.errors");
  const [isSaving, setIsSaving] = React.useState(false);
  const labelId = React.useId();
  const descId = React.useId();

  return (
    <SettingsGroup section="translation" title={t("translationTitle")}>
      <SettingsRow
        description={t("autoTranslateDesc")}
        descriptionId={descId}
        icon={TranslateIcon}
        label={t("autoTranslate")}
        labelId={labelId}
      >
        <Switch
          aria-busy={isSaving}
          aria-describedby={descId}
          aria-labelledby={labelId}
          checked={auto}
          disabled={isSaving}
          onCheckedChange={async next => {
            setIsSaving(true);
            let saved = false;
            try {
              saved = await onUpdate(next);
            } catch {
              saved = false;
            } finally {
              setIsSaving(false);
            }

            if (!saved) {
              toast.error(tErrors("title"), {
                description: tErrors("internal_server_error"),
              });

              return;
            }

            toast.success(t(next ? "autoTranslateOn" : "autoTranslateOff"), {
              description: t(
                next ? "autoTranslateOnDesc" : "autoTranslateOffDesc",
              ),
            });
          }}
        />
      </SettingsRow>
    </SettingsGroup>
  );
};
