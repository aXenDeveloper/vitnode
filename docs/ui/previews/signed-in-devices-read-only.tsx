import { ShieldCheckIcon } from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SignedInDevices } from "@vitnode/core/components/ui/signed-in-devices";

const DEVICES = [
  {
    deviceType: "desktop" as const,
    ipAddress: "192.0.2.31",
    isAdmin: true,
    isCurrent: false,
    lastActive: "2026-03-12T14:20",
    lastActiveLabel: "March 12, 14:20",
    name: "Edge on Windows",
    publicId: "work",
  },
  {
    deviceType: "mobile" as const,
    ipAddress: "2001:db8:85a3::8a2e:370:7334",
    isAdmin: false,
    isCurrent: false,
    lastActive: "2026-03-11T08:05",
    lastActiveLabel: "March 11, 08:05",
    name: "Chrome on Android",
    publicId: "phone",
  },
];

const SignedInDevicesReadOnlyPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Noah Patel’s devices</CardTitle>
    </CardHeader>
    <CardPanel>
      <SignedInDevices
        devices={DEVICES}
        labels={{ current: "This device" }}
        renderDetails={device => (
          <>
            <bdi>{device.ipAddress}</bdi>, last active{" "}
            <time dateTime={device.lastActive}>{device.lastActiveLabel}</time>
          </>
        )}
        renderName={device => (
          <>
            {device.name}
            {device.isAdmin ? (
              <Badge variant="info">
                <ShieldCheckIcon aria-hidden weight="duotone" />
                AdminCP session
              </Badge>
            ) : null}
          </>
        )}
      />
    </CardPanel>
  </Card>
);

export default SignedInDevicesReadOnlyPreview;
