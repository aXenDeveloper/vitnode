import { ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { SignedInDevices } from "@/components/ui/signed-in-devices";

import type { Device } from "./devices-query";
import type { RevokeDevice } from "./devices-revoke";

import { SettingsFacts } from "../settings-group";
import { RevokeDeviceButton } from "./revoke-device-button";

export const DeviceName = ({ device, id }: { device: Device; id?: string }) => {
  const t = useTranslations("core.auth.settings.devices");
  return (
    <>
      <span id={id}>
        {t("browser_on_os", { browser: device.browser, os: device.os })}
      </span>
      {device.sessionKinds.includes("admin") ? (
        <Badge title={t("admin_session_desc")} variant="info">
          <ShieldCheckIcon aria-hidden weight="duotone" />
          {t("admin_session")}
        </Badge>
      ) : null}
    </>
  );
};

export const DeviceList = ({
  devices,
  onRevoke,
}: {
  devices: Device[];
  onRevoke: RevokeDevice;
}) => {
  const t = useTranslations("core.auth.settings.devices");
  return (
    <SignedInDevices
      className="-mx-4 sm:-mx-5"
      devices={devices}
      labels={{ current: t("active_now") }}
      renderAction={(device, nameId) => (
        <RevokeDeviceButton
          browser={device.browser}
          deviceNameId={nameId}
          onRevoke={onRevoke}
          os={device.os}
          publicId={device.publicId}
          withLabel
        />
      )}
      renderDetails={device => (
        <SettingsFacts
          facts={[
            {
              hideLabel: true,
              label: t("ip_address"),
              value: <bdi>{device.ipAddress}</bdi>,
            },
            ...(device.isCurrent
              ? []
              : [
                  {
                    label: t("last_active"),
                    value: <DateFormat date={device.lastSeen} />,
                  },
                ]),
            {
              label: t("session_expires"),
              value: <DateFormat date={device.expiresAt} />,
            },
          ]}
        />
      )}
      renderName={device => <DeviceName device={device} />}
    />
  );
};
