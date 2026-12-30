import {
  DeviceMobileIcon,
  DeviceTabletIcon,
  MonitorIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { RevealPanel } from "@/components/reveal-panel";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  REVEAL_EXIT_TRANSITION,
  REVEAL_HIDDEN,
  REVEAL_SHOWN,
  REVEAL_TRANSITION,
} from "@/lib/motion";

import { Badge } from "./badge";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";

export const deviceIcons = {
  desktop: MonitorIcon,
  mobile: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
} as const;

interface SignedInDevice {
  deviceType: keyof typeof deviceIcons;
  /** The device this list is read on. It gets the `current` label and no action. */
  isCurrent: boolean;
  publicId: string;
  /** Why this sign-in looks unusual, in a few words. Moves the device to the top. */
  unusual?: string;
}

export interface SignedInDevicesProps<T extends SignedInDevice> {
  className?: string;
  devices: readonly T[];
  labels: {
    /** Status of the current device, such as "This device". */
    current: string;
  };
  /**
   * Buttons of another device: at the end of its row, or under the reason when
   * it is unusual. Point their aria-describedby at `nameId`.
   */
  renderAction?: (device: T, nameId: string) => React.ReactNode;
  /** One muted line under the name, such as the place and the last activity. */
  renderDetails: (device: T) => React.ReactNode;
  renderName: (device: T) => React.ReactNode;
}

// At least as fast as the fold of the reason, so rows never run into each other.
const MOVE = { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

/** Beside both lines, beside the name alone in a narrow list, under both in a very narrow one. */
const TRAILING =
  "col-start-3 row-span-2 row-start-1 @max-sm:row-span-1 @max-2xs:col-start-2 @max-2xs:row-start-3 @max-2xs:mt-1.5 @max-2xs:justify-self-start";

/** Unusual devices first, then this one, then the rest as given. */
const rankOf = ({ isCurrent, unusual }: SignedInDevice) =>
  unusual ? 0 : isCurrent ? 1 : 2;

const rowsOf = (list: HTMLElement) =>
  list.querySelectorAll<HTMLElement>(":scope > [data-device]");

/** Glides rows that change places. Rows that open or close move the others by themselves. */
const useRowGlide = (order: string) => {
  const listRef = React.useRef<HTMLUListElement>(null);
  const places = React.useRef(new Map<string, number>());
  const reduceMotion = useReducedMotion();

  // `offsetTop` ignores transforms, so a glide in progress never skews this.
  const measure = React.useCallback(() => {
    if (!listRef.current) return;
    places.current = new Map(
      [...rowsOf(listRef.current)].map(row => [
        row.dataset.device ?? "",
        row.offsetTop,
      ]),
    );
  }, []);

  React.useEffect(() => {
    if (!listRef.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(listRef.current);

    return () => observer.disconnect();
  }, [measure]);

  React.useLayoutEffect(() => {
    if (!listRef.current) return;
    const before = places.current;
    measure();
    if (reduceMotion) return;

    const moves = [...rowsOf(listRef.current)]
      .map(row => {
        const id = row.dataset.device ?? "";
        const to = places.current.get(id) ?? 0;

        return { by: (before.get(id) ?? to) - to, row };
      })
      .filter(({ by }) => Math.abs(by) > 1);
    const furthest = Math.max(...moves.map(({ by }) => Math.abs(by)));

    for (const { by, row } of moves) {
      // The row that travels furthest passes over the others.
      const zIndex = Math.abs(by) === furthest ? 1 : 0;
      row.animate(
        [
          { transform: `translateY(${by}px)`, zIndex },
          { transform: "translateY(0)", zIndex },
        ],
        MOVE,
      );
    }
  }, [measure, order, reduceMotion]);

  return listRef;
};

/** Moves the focus along when an answer takes the pressed button off its place. */
const useKeptFocus = (
  listRef: React.RefObject<HTMLUListElement | null>,
  devices: readonly SignedInDevice[],
) => {
  const focused = React.useRef<null | string>(null);

  React.useEffect(() => {
    const id = focused.current;
    const list = listRef.current;
    const active = document.activeElement;
    // A button that was loading may have dropped its focus to the body.
    const isHere = active === document.body || list?.contains(active);
    if (id === null || !list || !isHere) return;
    if (devices.every(({ publicId }) => publicId !== id)) {
      focused.current = null;
      list.focus({ preventScroll: true });

      return;
    }
    const row = [...rowsOf(list)].find(item => item.dataset.device === id);
    const action = row?.querySelector("[data-slot=device-action]");
    if (!action?.contains(active)) {
      action?.querySelector("button")?.focus({ preventScroll: true });
    }
  }, [devices, listRef]);

  return {
    onBlur: (event: React.FocusEvent) => {
      if (event.relatedTarget) focused.current = null;
    },
    onFocus: (event: React.FocusEvent) => {
      const action = event.target.closest("[data-slot=device-action]");
      focused.current =
        action?.closest<HTMLElement>("[data-device]")?.dataset.device ?? null;
    },
  };
};

const DeviceRow = <T extends SignedInDevice>({
  device,
  labels,
  renderAction,
  renderDetails,
  renderName,
}: Omit<SignedInDevicesProps<T>, "className" | "devices"> & { device: T }) => {
  const id = React.useId();
  const nameId = `${id}-name`;
  const Icon = deviceIcons[device.deviceType];
  const isUnusual = Boolean(device.unusual);
  const action = device.isCurrent ? null : renderAction?.(device, nameId);

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5">
      <span
        className={cn(
          "ease-fluid col-start-1 row-span-2 row-start-1 grid size-9 shrink-0 place-items-center self-start rounded-lg transition-colors duration-200 motion-reduce:transition-none",
          isUnusual
            ? ["bg-warn-soft", FEEDBACK_TONE_TEXT.warning]
            : "bg-muted text-muted-foreground",
        )}
      >
        <Icon aria-hidden className="size-5" weight="duotone" />
      </span>
      <span
        className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-snug font-medium wrap-anywhere"
        id={nameId}
      >
        {renderName(device)}
      </span>
      <div className="text-muted-foreground col-start-2 row-start-2 text-sm leading-relaxed text-pretty wrap-anywhere tabular-nums @max-sm:col-end-4">
        {renderDetails(device)}
      </div>
      {device.isCurrent ? (
        <Badge className={TRAILING} variant="success">
          {labels.current}
        </Badge>
      ) : isUnusual || !action ? null : (
        <div
          className={cn("flex items-center gap-2", TRAILING)}
          data-slot="device-action"
        >
          {action}
        </div>
      )}
      <RevealPanel
        className="col-start-2 col-end-4 row-start-4 overflow-y-clip text-sm"
        id={`${id}-unusual`}
        open={isUnusual}
      >
        <p
          className={cn(
            "leading-relaxed text-pretty",
            FEEDBACK_TONE_TEXT.warning,
          )}
        >
          {device.unusual}
        </p>
        {action ? (
          <div
            className="flex flex-wrap items-center gap-2 pt-2.5 pb-1.5 @max-sm:-ms-12"
            data-slot="device-action"
          >
            {action}
          </div>
        ) : null}
      </RevealPanel>
    </div>
  );
};

/**
 * Everywhere an account is signed in, one row per device. A device with an
 * `unusual` reason sits on top with its buttons under the reason and glides to
 * its place once the reason is gone. A device taken out of `devices` folds
 * away. The caller signs devices out and reports the result.
 *
 * Rows bring their own padding, so render the list flush in a `CardPanel`.
 *
 * @example
 * <SignedInDevices
 *   devices={devices}
 *   labels={{ current: "This device" }}
 *   renderAction={(device, nameId) => (
 *     <Button aria-describedby={nameId} onClick={() => signOut(device)}>Sign out</Button>
 *   )}
 *   renderDetails={device => device.lastActive}
 *   renderName={device => device.name}
 * />
 */
export const SignedInDevices = <T extends SignedInDevice>({
  className,
  devices,
  ...row
}: SignedInDevicesProps<T>) => {
  const reduceMotion = useReducedMotion();
  const sorted = devices.toSorted((a, b) => rankOf(a) - rankOf(b));
  const order = sorted.map(device => device.publicId).join(" ");
  const listRef = useRowGlide(order);
  const keptFocus = useKeptFocus(listRef, devices);

  return (
    <MotionFeatures>
      <ul
        className={cn(
          "@container relative isolate bg-inherit py-1.5 outline-none",
          className,
        )}
        data-slot="signed-in-devices"
        ref={listRef}
        tabIndex={-1}
        {...keptFocus}
      >
        <AnimatePresence initial={false}>
          {sorted.map((device, index) => {
            const next = sorted[index + 1];

            return (
              <m.li
                animate={reduceMotion ? { opacity: 1 } : REVEAL_SHOWN}
                className="relative overflow-y-clip bg-inherit"
                data-device={device.publicId}
                exit={{
                  ...(reduceMotion ? { opacity: 0 } : REVEAL_HIDDEN),
                  transition: REVEAL_EXIT_TRANSITION,
                }}
                initial={reduceMotion ? { opacity: 0 } : REVEAL_HIDDEN}
                key={device.publicId}
                transition={REVEAL_TRANSITION}
              >
                <DeviceRow device={device} {...row} />
                <span
                  aria-hidden
                  className={cn(
                    "bg-border absolute inset-x-4 bottom-0 h-px opacity-0 transition-opacity duration-200",
                    device.unusual && next && !next.unusual && "opacity-100",
                  )}
                />
              </m.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </MotionFeatures>
  );
};
