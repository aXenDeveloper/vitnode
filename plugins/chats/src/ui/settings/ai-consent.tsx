import { GlobeIcon, LockKeyIcon, SparkleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { SettingsGroup } from "@vitnode/core/views/auth/settings/settings-group";
import React from "react";
import { useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";

import { SwitchRow } from "./preference-rows";
import { useSavePreferences } from "./use-preferences";

type ConsentKey = "aiGlobal" | "aiPrivate";

const FACTS = ["what", "never", "who", "stop"] as const;

/**
 * The member's agreement to have chats processed by the site's AI provider.
 * Turning it on always goes through the explanation first; turning it off is
 * one tap.
 */
export const AiConsentSettings = ({ profile }: { profile: ViewerProfile }) => {
  const t = useTranslations("@vitnode/chats.settings.ai");
  const { isSaving, save } = useSavePreferences();
  const [asking, setAsking] = React.useState<ConsentKey | null>(null);
  const [shown, setShown] = React.useState<ConsentKey>("aiPrivate");
  const { limits, preferences, settings } = profile;
  // Asked even of members who may not use AI: a chat needs everyone's consent.
  const hasGlobal =
    settings.globalAiEnabled && settings.globalEnabled && limits.canReadGlobal;
  if (!settings.privateAiEnabled && !hasGlobal) return null;

  const change = (key: ConsentKey) => (isOn: boolean) => {
    if (isOn) {
      setShown(key);
      setAsking(key);

      return;
    }
    save({ [key]: false }, t(key));
  };

  return (
    <SettingsGroup
      description={t("desc")}
      footer={t("withdraw")}
      section="chats-ai"
      title={t("title")}
    >
      {settings.privateAiEnabled ? (
        <SwitchRow
          checked={preferences.aiPrivate}
          description={t("aiPrivate_desc")}
          disabled={isSaving}
          icon={LockKeyIcon}
          label={t("aiPrivate")}
          onChange={change("aiPrivate")}
        />
      ) : null}
      {hasGlobal ? (
        <SwitchRow
          checked={preferences.aiGlobal}
          description={t("aiGlobal_desc")}
          disabled={isSaving}
          icon={GlobeIcon}
          label={t("aiGlobal")}
          onChange={change("aiGlobal")}
        />
      ) : null}
      <Dialog
        onOpenChange={open => {
          if (!open) setAsking(null);
        }}
        open={asking !== null}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t(`consent.${shown}.title`)}</DialogTitle>
            <DialogDescription>{t(`consent.${shown}.desc`)}</DialogDescription>
          </DialogHeader>
          <ul className="flex list-disc flex-col gap-2 ps-5 text-sm leading-relaxed text-pretty">
            {FACTS.map(fact => (
              <li key={fact}>{t(`consent.${shown}.${fact}`)}</li>
            ))}
          </ul>
          <DialogFooter>
            <DialogCancel />
            <Button
              onClick={() => {
                save({ [shown]: true }, t(shown));
                setAsking(null);
              }}
            >
              <SparkleIcon aria-hidden="true" weight="duotone" />
              {t("consent.agree")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsGroup>
  );
};
