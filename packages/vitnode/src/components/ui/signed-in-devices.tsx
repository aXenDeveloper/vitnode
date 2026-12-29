import {
  DeviceMobileIcon,
  DeviceTabletIcon,
  MonitorIcon,
} from "@phosphor-icons/react/ssr";
import { useId, type ReactNode } from "react";

import { Badge } from "./badge";

export const deviceIcons = {
  desktop: MonitorIcon,
  mobile: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
} as const;

interface SignedInDevice {
  deviceType: keyof typeof deviceIcons;
  ipAddress: string;
  isCurrent: boolean;
  publicId: string;
}

export interface SignedInDevicesProps<T extends SignedInDevice> {
  devices: readonly T[];
  labels: {
    activeNow: string;
    expires: string;
    ipAddress: string;
    lastActive: string;
  };
  /** Only called for other devices. Associate the action with its device using aria-describedby. */
  renderAction?: (device: T, nameId: string) => ReactNode;
  renderExpiry: (device: T) => ReactNode;
  renderLastActive: (device: T) => ReactNode;
  renderName: (device: T) => ReactNode;
}

/** Device identities and session details in a compact, container-responsive list. */
export const SignedInDevices = <T extends SignedInDevice>({
  devices,
  labels,
  renderAction,
  renderExpiry,
  renderLastActive,
  renderName,
}: SignedInDevicesProps<T>) => {
  const prefix = useId();
  if (devices.length === 0) return null;

  return (
    <ul className="@container divide-y text-sm" data-slot="signed-in-devices">
      {devices.map(device => {
        const Icon = deviceIcons[device.deviceType];
        const nameId = prefix + device.publicId;
        return (
          <li className="flex flex-col gap-3 py-4" key={device.publicId}>
            <div className="flex items-center gap-3">
              <span className="bg-muted text-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                <Icon aria-hidden className="size-5" weight="duotone" />
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span
                  className="flex min-w-0 flex-wrap items-center gap-2 font-medium wrap-anywhere"
                  id={nameId}
                >
                  {renderName(device)}
                </span>
                {device.isCurrent && (
                  <Badge variant="success">{labels.activeNow}</Badge>
                )}
              </div>
              {!device.isCurrent && renderAction?.(device, nameId)}
            </div>
            <dl className="grid gap-x-5 gap-y-2 leading-relaxed wrap-anywhere tabular-nums @sm:grid-cols-2 @2xl:has-[>:nth-child(3)]:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">{labels.ipAddress}</dt>
                <dd>
                  <bdi>{device.ipAddress}</bdi>
                </dd>
              </div>
              {!device.isCurrent && (
                <div>
                  <dt className="text-muted-foreground">{labels.lastActive}</dt>
                  <dd>{renderLastActive(device)}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">{labels.expires}</dt>
                <dd>{renderExpiry(device)}</dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
};
