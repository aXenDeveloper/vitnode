import { DevicesIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { EmptyMessage } from "@/components/ui/empty";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { Device } from "./devices-query";
import type { RevokeDevice } from "./devices-revoke";

import { SettingsGroup } from "../settings-group";
import { DeviceList } from "./device-item";
import { isRevokableDevice } from "./devices-revoke";
import { OtherDevicesTable } from "./other-devices-table";

export const DevicesContent = ({
  devices,
  onRevoke,
}: {
  devices: Device[];
  onRevoke: RevokeDevice;
}) => {
  const t = useTranslations("core.auth.settings.devices");
  if (devices.length === 0) {
    return (
      <EmptyMessage
        illustration="devices"
        icon={<DevicesIcon aria-hidden weight="duotone" />}
      >
        {t("empty")}
      </EmptyMessage>
    );
  }

  const current = devices.filter(device => device.isCurrent);
  const others = devices.filter(isRevokableDevice);

  return (
    <>
      {current.length === 0 ? null : (
        <SettingsGroup
          list={false}
          section="this-device"
          title={t("current_device")}
        >
          <DeviceList devices={current} onRevoke={onRevoke} />
        </SettingsGroup>
      )}

      <SettingsGroup
        list={false}
        section="other-devices"
        title={
          <>
            {t("other_devices")}
            {others.length === 0 ? null : (
              <Badge className="tabular-nums" variant="secondary">
                <SlidingNumber value={others.length} />
              </Badge>
            )}
          </>
        }
      >
        {others.length === 0 ? (
          <EmptyMessage
            illustration="devices"
            icon={<DevicesIcon aria-hidden weight="duotone" />}
          >
            {t("others_empty")}
          </EmptyMessage>
        ) : others.length === 1 ? (
          <DeviceList devices={others} onRevoke={onRevoke} />
        ) : (
          <OtherDevicesTable devices={others} onRevoke={onRevoke} />
        )}
      </SettingsGroup>
    </>
  );
};
