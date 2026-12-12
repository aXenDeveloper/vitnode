import { CheckIcon, DownloadIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CopyButton } from "@/components/ui/copy-button";
import { DialogFooter } from "@/components/ui/dialog";

const downloadText = (fileName: string, text: string) => {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

/**
 * Freshly made recovery codes: shown once, with Copy and Download, and a
 * required "I saved them" checkbox before `onDone`.
 */
export const RecoveryCodes = ({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.recovery_codes");
  const [saved, setSaved] = React.useState(false);
  const text = `${codes.join("\n")}\n`;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {t("desc")}
      </p>
      <ul
        aria-label={t("list_label")}
        className="bg-muted grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg p-4 font-mono text-sm tabular-nums"
      >
        {codes.map(code => (
          <li className="text-foreground select-all" key={code}>
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <CopyButton content={text} size="sm" variant="outline">
          {t("copy")}
        </CopyButton>
        <Button
          onClick={() => {
            downloadText("recovery-codes.txt", text);
          }}
          size="sm"
          variant="outline"
        >
          <DownloadIcon aria-hidden="true" />
          {t("download")}
        </Button>
      </div>
      <label className="flex items-start gap-3 text-sm leading-relaxed">
        <Checkbox
          checked={saved}
          className="mt-1"
          onCheckedChange={checked => {
            setSaved(checked);
          }}
        />
        {t("saved")}
      </label>
      <DialogFooter>
        <Button disabled={!saved} onClick={onDone}>
          <CheckIcon aria-hidden="true" />
          {t("done")}
        </Button>
      </DialogFooter>
    </div>
  );
};
