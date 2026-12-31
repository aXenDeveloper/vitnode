import { cn } from "cn";
import { cubicBezier } from "motion/react";
import React from "react";
import { createPortal } from "react-dom";

import type { ReactionLook } from "./reaction-icon";

import { ReactionIcon } from "./reaction-icon";

export interface ReactionFlightPlan {
  code: string;
  from: DOMRect;
  id: number;
}

const FLIGHT_MS = 460;
const easeFlight = cubicBezier(0.45, 0, 0.2, 1);
/** How far above the straight line the icon arcs, in px. */
const ARC = 24;
/** The tilt and growth at the top of the arc. */
const TILT_DEG = -12;
const BULGE = 0.3;
const SPARKS = 8;
const TARGET_TIMEOUT_MS = 800;

export const REACTION_ICON_ATTRIBUTE = "data-reaction-icon";

const reducedMotionQuery = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)");

export const prefersReducedMotion = () => reducedMotionQuery().matches;

/** Squashes the icon as if it caught something, then lets it wobble back. */
export const popReactionIcon = (element: HTMLElement | null) => {
  if (prefersReducedMotion()) return;
  element?.animate(
    [
      { transform: "scale(1.5, 0.9)" },
      { offset: 0.3, transform: "scale(0.9, 1.12)" },
      { offset: 0.55, transform: "scale(1.06, 0.96)" },
      { offset: 0.8, transform: "scale(0.98, 1.02)" },
      { transform: "scale(1)" },
    ],
    { duration: 460, easing: "ease-out" },
  );
};

/** A ring of dots bursting out of the centre of `rect`, then gone. */
const burstSparks = (rect: DOMRect) => {
  const burst = document.createElement("span");
  burst.setAttribute("aria-hidden", "true");
  burst.className = "pointer-events-none fixed z-60 size-0";
  burst.style.left = `${rect.left + rect.width / 2}px`;
  burst.style.top = `${rect.top + rect.height / 2}px`;
  document.body.append(burst);

  const animations = Array.from({ length: SPARKS }, (_, index) => {
    const far = index % 2 === 0;
    const angle = (index / SPARKS) * Math.PI * 2;
    const radius = far ? 18 : 13;
    const dot = document.createElement("span");
    dot.className = cn(
      "bg-primary absolute -translate-1/2 rounded-full",
      far ? "size-1" : "size-0.75",
    );
    burst.append(dot);

    return dot.animate(
      [
        { opacity: 0, transform: "translate(0, 0)" },
        { offset: 0.4, opacity: 1 },
        {
          opacity: 0,
          transform: `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px)`,
        },
      ],
      {
        delay: far ? 0 : 40,
        duration: 500,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      },
    );
  });

  void Promise.allSettled(
    animations.map(async ({ finished }) => finished),
  ).then(() => {
    burst.remove();
  });
};

const lerp = (from: number, to: number, progress: number) =>
  from + (to - from) * progress;

export const ReactionFlight = ({
  flight,
  list,
  onLand,
  reaction,
}: {
  flight: ReactionFlightPlan;
  list: React.RefObject<HTMLElement | null>;
  onLand: () => void;
  reaction: ReactionLook;
}) => {
  const ghostRef = React.useRef<HTMLSpanElement>(null);
  const land = React.useEffectEvent(onLand);

  React.useLayoutEffect(() => {
    const ghost = ghostRef.current;
    if (!ghost) return;
    const { from } = flight;
    const size = ghost.offsetWidth || 16;
    const selector = `[${REACTION_ICON_ATTRIBUTE}="${CSS.escape(flight.code)}"]`;
    const findTarget = () =>
      list.current?.querySelector<HTMLElement>(selector) ?? null;
    const place = (progress: number, to: DOMRect) => {
      const peak = Math.sin(Math.PI * progress);
      const scale =
        lerp(from.width / size, to.width / size, progress) * (1 + BULGE * peak);
      const x = lerp(
        from.left + from.width / 2,
        to.left + to.width / 2,
        progress,
      );
      const y =
        lerp(from.top + from.height / 2, to.top + to.height / 2, progress) -
        ARC * peak;
      ghost.style.transform = `translate3d(${x - size / 2}px, ${y - size / 2}px, 0) rotate(${TILT_DEG * peak}deg) scale(${scale})`;
    };

    place(0, from);
    ghost.style.visibility = "visible";

    const startedAt = performance.now();
    const motion = reducedMotionQuery();
    let target = findTarget();
    let takeoff = startedAt;

    // Wait for the optimistic pill, then follow its live position as the
    // other pills move. Both phases share one cancellable frame.
    const tick = (now: number): void => {
      if (motion.matches) return land();
      if (!target) {
        target = findTarget();
        if (!target) {
          if (now - startedAt > TARGET_TIMEOUT_MS) return land();
          frame = requestAnimationFrame(tick);
          return;
        }
        takeoff = now;
      }
      if (!target.isConnected) return land();

      const elapsed = Math.max(0, now - takeoff);
      const rect = target.getBoundingClientRect();
      if (elapsed >= FLIGHT_MS) {
        popReactionIcon(target);
        burstSparks(rect);
        land();
        return;
      }

      place(easeFlight(elapsed / FLIGHT_MS), rect);
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [flight, list]);

  return createPortal(
    <span
      aria-hidden="true"
      // Mounted only while the icon flies, so the hint goes with it.
      // react-doctor-disable-next-line react-doctor/no-permanent-will-change
      className="pointer-events-none invisible fixed top-0 left-0 z-60 inline-flex will-change-transform"
      ref={ghostRef}
    >
      <ReactionIcon reaction={reaction} />
    </span>,
    // Mounts only after a press on a reaction, so never on the server.
    // react-doctor-disable-next-line react-doctor/no-unguarded-browser-global-in-render-or-hook-init
    document.body,
  );
};
