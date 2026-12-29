import { CheckIcon, DownloadIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { saveBlob } from "@/lib/save-blob";

export const RecoveryCodeActions = ({ codes }: { codes: string[] }) => {
  const t = useTranslations("core.auth.settings.two_factor.recovery_codes");
  const text = `${codes.join("\n")}\n`;

  return (
    <div className="flex flex-wrap justify-center gap-2">
      <CopyButton content={text} size="sm" variant="outline">
        {t("copy")}
      </CopyButton>
      <Button
        onClick={() => {
          saveBlob(
            new Blob([text], { type: "text/plain;charset=utf-8" }),
            "recovery-codes.txt",
          );
        }}
        size="sm"
        variant="outline"
      >
        <DownloadIcon aria-hidden="true" />
        {t("download")}
      </Button>
    </div>
  );
};

/** The one-time codes and the acknowledgement required before continuing. */
export const RecoveryCodes = ({
  codes,
  onDone,
  standalone = false,
  isLeaving,
}: {
  codes: string[];
  isLeaving?: boolean;
  onDone: () => void;
  /** The standalone page already explains how to save the codes. */
  standalone?: boolean;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.recovery_codes");
  const [saved, setSaved] = React.useState(false);

  return (
    <div className="@container flex min-w-0 flex-col gap-4">
      {!standalone ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("desc")}
        </p>
      ) : null}
      <ul
        aria-label={t("list_label")}
        className="bg-muted text-foreground grid grid-cols-1 gap-2 rounded-lg p-3 font-mono text-sm tabular-nums sm:gap-x-4 sm:p-4 @2xs:grid-cols-2"
      >
        {codes.map(code => (
          <li className="wrap-anywhere select-all" key={code}>
            {code}
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed pointer-coarse:min-h-11">
        <Checkbox
          checked={saved}
          className="mt-1"
          onCheckedChange={checked => {
            setSaved(checked);
          }}
        />
        {t("saved")}
      </label>
      <Button disabled={!saved} isLoading={isLeaving} onClick={onDone}>
        <CheckIcon aria-hidden="true" />
        {t("done")}
      </Button>
    </div>
  );
};
