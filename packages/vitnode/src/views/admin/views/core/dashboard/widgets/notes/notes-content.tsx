import {
  CheckIcon,
  SpinnerGapIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Textarea } from "@/components/ui/textarea";

import { saveWidgetSettingsInBrowser } from "../widget-mutations";

const AUTOSAVE_DELAY = 1200;
export const NOTES_MAX_LENGTH = 10_000;

export const NotesContent = ({
  defaultValue,
  widgetId,
}: {
  defaultValue: string;
  widgetId: string;
}) => {
  const t = useTranslations("admin.dashboard.widgets.notes");
  const [value, setValue] = React.useState(defaultValue);
  const [status, setStatus] = React.useState<
    "error" | "idle" | "saved" | "saving"
  >("idle");
  const savedValueRef = React.useRef(defaultValue);

  React.useEffect(() => {
    if (value === savedValueRef.current) return;

    const timeout = setTimeout(async () => {
      setStatus("saving");
      const pending = value;
      const res = await saveWidgetSettingsInBrowser({
        settings: { content: pending },
        widgetId,
      });

      if (res?.error) {
        setStatus("error");

        return;
      }

      savedValueRef.current = pending;
      setStatus("saved");
    }, AUTOSAVE_DELAY);

    return () => clearTimeout(timeout);
  }, [value, widgetId]);

  return (
    <div className="flex flex-1 flex-col gap-2">
      <Textarea
        aria-label={t("title")}
        className="min-h-32 flex-1 resize-none"
        maxLength={NOTES_MAX_LENGTH}
        onChange={event => {
          setValue(event.target.value);
          setStatus("idle");
        }}
        placeholder={t("placeholder")}
        value={value}
      />

      <p
        aria-live="polite"
        className={cn(
          "flex min-h-5 items-center gap-1.5 text-xs",
          status === "error" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {status === "error" && (
          <>
            <WarningIcon aria-hidden className="size-3" weight="duotone" />
            {t("error")}
          </>
        )}
        {status === "saving" && (
          <>
            <SpinnerGapIcon
              aria-hidden
              className="size-3 animate-spin"
              weight="duotone"
            />
            {t("saving")}
          </>
        )}
        {status === "saved" && (
          <>
            <CheckIcon aria-hidden className="size-3" weight="duotone" />
            {t("saved")}
          </>
        )}
      </p>
    </div>
  );
};
