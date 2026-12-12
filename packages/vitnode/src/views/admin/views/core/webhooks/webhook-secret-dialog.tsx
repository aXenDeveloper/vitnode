import { useId } from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useLastPresent } from "@/hooks/use-last-present";

/** What the dialog shows: a new webhook's secret, or a rotated one. */
export interface WebhookSecretState {
  kind: "created" | "rotated";
  secret: string;
}

/** Shows a signing secret once, with a copy button. Closing it is the only way out. */
export const WebhookSecretDialog = ({
  onClose,
  state: openState,
}: {
  onClose: () => void;
  state: null | WebhookSecretState;
}) => {
  const t = useTranslations("admin.webhooks.secret");
  const state = useLastPresent(openState);
  const inputId = useId();

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={openState !== null}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-balance">
            {state?.kind === "rotated" ? t("rotated_title") : t("title")}
          </DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            {state?.kind === "rotated" ? t("rotated_desc") : t("desc")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium" htmlFor={inputId}>
            {t("label")}
          </label>
          <div className="flex items-center gap-2">
            <Input
              className="min-w-0 flex-1 font-mono text-sm"
              id={inputId}
              onFocus={event => {
                event.currentTarget.select();
              }}
              readOnly
              value={state?.secret ?? ""}
            />
            <CopyButton aria-label={t("label")} content={state?.secret ?? ""} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={onClose} variant="outline">
            {t("done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
