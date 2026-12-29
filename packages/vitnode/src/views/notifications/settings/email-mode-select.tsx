import type { NotificationEmailMode } from "@vitnode/api/lib/notifications/types";

import { NOTIFICATION_EMAIL_MODES } from "@vitnode/api/lib/notifications/types";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export const EmailModeSelect = ({
  className,
  modes = NOTIFICATION_EMAIL_MODES,
  onSelect,
  ...props
}: Omit<
  React.ComponentProps<typeof NativeSelect>,
  "onChange" | "onSelect" | "size"
> & {
  modes?: readonly NotificationEmailMode[];
  onSelect: (mode: NotificationEmailMode) => void;
}) => {
  const t = useTranslations("core.auth.settings.notifications.email_modes");

  return (
    <NativeSelect
      {...props}
      className={cn("w-40 text-base pointer-fine:text-sm", className)}
      onChange={event => {
        const next = modes.find(mode => mode === event.target.value);
        if (next) onSelect(next);
      }}
      size="sm"
    >
      {modes.map(mode => (
        <NativeSelectOption key={mode} value={mode}>
          {t(mode)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
};
