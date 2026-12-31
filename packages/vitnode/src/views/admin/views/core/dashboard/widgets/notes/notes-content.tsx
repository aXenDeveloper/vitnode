import {
  CheckIcon,
  SpinnerGapIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Textarea } from "@/components/ui/textarea";
import { useAdminIdentity } from "@/tanstack/admin/identity";

import type { DashboardMutationResult } from "../dashboard-actions";
import type { DashboardStoredLayout } from "../layout-query";

import { dashboardLayoutQueryKey } from "../layout-query";
import { saveWidgetSettingsInBrowser } from "../widget-mutations";

const AUTOSAVE_DELAY = 1200;
export const NOTES_MAX_LENGTH = 10_000;
const NOTHING_SAVED: Promise<DashboardMutationResult> =
  Promise.resolve(undefined);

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
  const queryClient = useQueryClient();
  const adminUserId = useAdminIdentity();
  /** The text last sent, or `null` when sending it failed. */
  const sentRef = React.useRef<null | string>(defaultValue);
  const queueRef = React.useRef(NOTHING_SAVED);

  /** One save at a time, so an older text never lands over a newer one. */
  const save = async (content: string) => {
    sentRef.current = content;
    const saving = queueRef.current.then(
      async () =>
        await saveWidgetSettingsInBrowser({ settings: { content }, widgetId }),
    );
    queueRef.current = saving;
    const failed = Boolean((await saving)?.error);
    const isNewest = sentRef.current === content;
    if (failed && isNewest) sentRef.current = null;

    return { failed, isNewest };
  };

  const autosave = React.useEffectEvent(async () => {
    setStatus("saving");
    const { failed, isNewest } = await save(value);
    if (isNewest) setStatus(failed ? "error" : "saved");
  });

  React.useEffect(() => {
    if (value === sentRef.current) return;

    const timeout = setTimeout(() => void autosave(), AUTOSAVE_DELAY);

    return () => clearTimeout(timeout);
  }, [value]);

  const leave = React.useEffectEvent(() => {
    if (value !== sentRef.current) void save(value);
    void queueRef.current.then(result => {
      if (result?.error) toast.error(t("error"));
    });
    if (value === defaultValue) return;

    // Only now: the board remounts this widget when its stored settings change,
    // which would take the focus away while typing.
    queryClient.setQueryData<DashboardStoredLayout>(
      dashboardLayoutQueryKey(adminUserId),
      layout => {
        if (!layout) return layout;

        const stored = layout.find(item => item.id === widgetId);
        const item = {
          ...stored,
          id: widgetId,
          settings: { ...stored?.settings, content: value },
        };

        return stored
          ? layout.map(other => (other === stored ? item : other))
          : [...layout, item];
      },
    );
  });
  React.useEffect(() => () => leave(), []);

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
              className="size-3 motion-safe:animate-spin"
            />
            {t("saving")}
          </>
        )}
        {status === "saved" && (
          <>
            <CheckIcon aria-hidden className="size-3" />
            {t("saved")}
          </>
        )}
      </p>
    </div>
  );
};
