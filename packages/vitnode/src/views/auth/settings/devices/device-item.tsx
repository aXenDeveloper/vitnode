import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { DeviceMobileIcon } from "@/icons/device-mobile";
import { DeviceTabletIcon } from "@/icons/device-tablet";
import { MonitorIcon } from "@/icons/monitor";

import type { Device } from "./devices-query";

import { SettingsFacts, SettingsRow } from "../settings-group";

export const deviceIcons = {
  desktop: MonitorIcon,
  mobile: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
} as const;

export const DeviceName = ({ device, id }: { device: Device; id?: string }) => {
  const t = useTranslations("core.auth.settings.devices");
  return (
    <>
      <span id={id}>
        {t("browser_on_os", { browser: device.browser, os: device.os })}
      </span>
      {device.sessionKinds.includes("admin") ? (
        <Badge title={t("admin_session_desc")} variant="outline">
          {t("admin_session")}
        </Badge>
      ) : null}
    </>
  );
};

export const CurrentDevice = ({ device }: { device: Device }) => {
  const t = useTranslations("core.auth.settings.devices");
  return (
    <SettingsRow
      description={
        <SettingsFacts
          facts={[
            {
              hideLabel: true,
              label: t("last_active"),
              value: (
                <span className="text-foreground">
                  <span
                    aria-hidden="true"
                    className="bg-success me-1.5 inline-block size-1.5 rounded-full align-middle"
                  />
                  {t("active_now")}
                </span>
              ),
            },
            {
              hideLabel: true,
              label: t("ip_address"),
              value: device.ipAddress,
            },
            {
              label: t("session_expires"),
              value: <DateFormat date={device.expiresAt} />,
            },
          ]}
        />
      }
      icon={deviceIcons[device.deviceType]}
      label={<DeviceName device={device} />}
    />
  );
};
