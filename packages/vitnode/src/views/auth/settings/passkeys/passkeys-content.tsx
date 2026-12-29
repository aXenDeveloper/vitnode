import { KeyIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { EmptyMessage } from "@/components/ui/empty";

import type {
  AddPasskey,
  DeletePasskey,
  RenamePasskey,
} from "./passkeys-mutations";
import type { Passkey } from "./passkeys-query";

import { usePasskeySupport } from "../../passkeys/webauthn";
import { SETTINGS_ROW, SettingsGroup } from "../settings-group";
import { AddPasskeyButton } from "./add-passkey-button";
import { PasskeyItem } from "./passkey-item";

export const PasskeysContent = ({
  isPasswordEnabled,
  onAdd,
  onDelete,
  onRename,
  passkeys,
}: {
  isPasswordEnabled: boolean;
  onAdd: AddPasskey;
  onDelete: DeletePasskey;
  onRename: RenamePasskey;
  passkeys: Passkey[];
}) => {
  const t = useTranslations("core.auth.settings.passkeys");
  const isSupported = usePasskeySupport();
  const hintId = React.useId();

  const hint = isSupported ? null : t("unsupported_hint");

  return (
    <SettingsGroup
      action={
        <AddPasskeyButton
          describedBy={hint ? hintId : undefined}
          isSupported={isSupported}
          onAdd={onAdd}
        />
      }
      description={t("desc")}
      footer={hint ? <span id={hintId}>{hint}</span> : undefined}
      section="passkeys"
      title={t("title")}
    >
      {passkeys.length === 0 ? (
        <li className={SETTINGS_ROW}>
          <EmptyMessage
            illustration="security"
            icon={<KeyIcon aria-hidden weight="duotone" />}
          >
            {t("empty")}
          </EmptyMessage>
        </li>
      ) : (
        passkeys.map(passkey => (
          <PasskeyItem
            isPasswordEnabled={isPasswordEnabled}
            key={passkey.id}
            onDelete={onDelete}
            onRename={onRename}
            passkey={passkey}
          />
        ))
      )}
    </SettingsGroup>
  );
};
