import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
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
    return <p className="text-muted-foreground text-sm">{t("empty")}</p>;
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
          <p className="text-muted-foreground py-3 text-sm">
            {t("others_empty")}
          </p>
        ) : others.length === 1 ? (
          <DeviceList devices={others} onRevoke={onRevoke} />
        ) : (
          <OtherDevicesTable devices={others} onRevoke={onRevoke} />
        )}
      </SettingsGroup>
    </>
  );
};
