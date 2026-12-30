import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  KeyIcon,
  SignOutIcon,
} from "@phosphor-icons/react/ssr";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { AlertReveal } from "@vitnode/core/components/ui/alert-reveal";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SignedInDevices } from "@vitnode/core/components/ui/signed-in-devices";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import React from "react";
import { toast } from "sonner";

interface Device {
  deviceType: "desktop" | "mobile" | "tablet";
  isCurrent: boolean;
  lastActive: string;
  name: string;
  place: string;
  publicId: string;
  unusual?: string;
}

const DEVICES: Device[] = [
  {
    deviceType: "desktop",
    isCurrent: true,
    lastActive: "active now",
    name: "Studio laptop",
    place: "Gdynia",
    publicId: "laptop",
  },
  {
    deviceType: "mobile",
    isCurrent: false,
    lastActive: "40 minutes ago",
    name: "Pixel phone",
    place: "Gdynia",
    publicId: "phone",
  },
  {
    deviceType: "desktop",
    isCurrent: false,
    lastActive: "3:52 AM",
    name: "Edge on Windows",
    place: "Near Porto",
    publicId: "unknown",
    unusual: "First sign-in from Portugal",
  },
  {
    deviceType: "tablet",
    isCurrent: false,
    lastActive: "Sunday",
    name: "Kitchen tablet",
    place: "Sopot",
    publicId: "tablet",
  },
  {
    deviceType: "desktop",
    isCurrent: false,
    lastActive: "March 4",
    name: "Library computer",
    place: "Gdynia",
    publicId: "library",
  },
];

type Pending = { action: "known" | "out"; id: string } | null;

const SignedInDevicesPreview = () => {
  const [devices, setDevices] = React.useState(DEVICES);
  const [pending, setPending] = React.useState<Pending>(null);
  const [offerFor, setOfferFor] = React.useState<null | string>(null);

  // Stands in for the request that ends the sessions.
  const run = (next: Pending, done: () => void) => {
    setPending(next);
    window.setTimeout(() => {
      setPending(null);
      done();
    }, 700);
  };

  const signOut = (device: Device) => {
    run({ action: "out", id: device.publicId }, () => {
      setDevices(current =>
        current.filter(item => item.publicId !== device.publicId),
      );
      if (device.unusual) setOfferFor(device.name);
      toast.success("Device signed out", { description: device.name });
    });
  };

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Signed-in devices</CardTitle>
        <CardAction>
          <Button
            disabled={devices === DEVICES || pending !== null}
            onClick={() => {
              setDevices(DEVICES);
              setOfferFor(null);
            }}
            size="sm"
            variant="ghost"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Start over
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel>
        <SignedInDevices
          devices={devices}
          labels={{ current: "This device" }}
          renderAction={(device, nameId) => {
            const isPending = pending?.id === device.publicId;

            return (
              <>
                <Button
                  aria-describedby={nameId}
                  disabled={pending !== null}
                  isLoading={isPending && pending.action === "out"}
                  onClick={() => signOut(device)}
                  size="sm"
                  variant={device.unusual ? "default" : "outline"}
                >
                  <SignOutIcon aria-hidden />
                  Sign out
                </Button>
                {device.unusual ? (
                  <Button
                    aria-describedby={nameId}
                    disabled={pending !== null}
                    isLoading={isPending && pending.action === "known"}
                    onClick={() =>
                      run({ action: "known", id: device.publicId }, () =>
                        setDevices(current =>
                          current.map(({ unusual, ...item }) =>
                            item.publicId === device.publicId
                              ? item
                              : { ...item, unusual },
                          ),
                        ),
                      )
                    }
                    size="sm"
                    variant="outline"
                  >
                    <CheckIcon aria-hidden />
                    This was me
                  </Button>
                ) : null}
              </>
            );
          }}
          renderDetails={device => `${device.place}, ${device.lastActive}`}
          renderName={device => device.name}
        />
      </CardPanel>
      <AlertReveal className="pt-1">
        {offerFor ? (
          <Alert variant="warning">
            <AlertTitle>{offerFor} is signed out</AlertTitle>
            <AlertDescription>
              If you don’t know who used it, choose a new password.
            </AlertDescription>
            <AlertAction>
              <Button
                onClick={() => {
                  setOfferFor(null);
                  toast.info("This would open your password page");
                }}
                size="sm"
                variant="outline"
              >
                <KeyIcon aria-hidden weight="duotone" />
                Change password
              </Button>
            </AlertAction>
          </Alert>
        ) : null}
      </AlertReveal>
      <CardFooter className="justify-between">
        <span>
          <SlidingNumber value={devices.length} />{" "}
          {devices.length === 1 ? "device" : "devices"} signed in
        </span>
        <Button
          disabled={devices.length === 1 || pending !== null}
          isLoading={pending?.id === "others"}
          onClick={() =>
            run({ action: "out", id: "others" }, () => {
              setDevices(current => current.filter(item => item.isCurrent));
              toast.success("Other devices signed out", {
                description: "Only this device is still signed in.",
              });
            })
          }
          size="sm"
          variant="outline"
        >
          <SignOutIcon aria-hidden />
          Sign out all others
        </Button>
      </CardFooter>
    </Card>
  );
};

export default SignedInDevicesPreview;
