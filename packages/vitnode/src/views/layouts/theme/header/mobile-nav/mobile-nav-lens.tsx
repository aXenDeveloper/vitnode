import { LayoutGroup } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

const LENS_SPRING = {
  type: "spring",
  visualDuration: 0.35,
  bounce: 0.2,
} as const;
const INSTANT = { duration: 0 };

interface LensState {
  /** The tab whose drawer is open; it takes the lens from the current page. */
  expanded: null | string;
  setExpanded: (id: string, open: boolean) => void;
}

const LensContext = React.createContext<LensState | null>(null);

/**
 * Scopes one tab bar's lens: tabs inside share a single sliding lens, and a
 * second bar on the page (the AdminCP preview) keeps its own.
 */
export const MobileNavLensProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const id = React.useId();
  const [expanded, setExpandedState] = React.useState<null | string>(null);
  const setExpanded = React.useCallback((tab: string, open: boolean) => {
    setExpandedState(previous =>
      open ? tab : previous === tab ? null : previous,
    );
  }, []);
  const value = React.useMemo(
    () => ({ expanded, setExpanded }),
    [expanded, setExpanded],
  );

  return (
    <MotionFeatures withLayoutAndDrag>
      <LayoutGroup id={id}>
        <LensContext value={value}>{children}</LensContext>
      </LayoutGroup>
    </MotionFeatures>
  );
};

/**
 * The glass lens behind the selected tab. A tab with an open drawer holds it;
 * otherwise the tab for the current page does. Place it first inside a tab
 * that is `relative isolate`, so it sits under the icon and label.
 */
export const MobileNavTabLens = ({
  current = false,
  id,
  open = false,
}: {
  current?: boolean;
  id: string;
  open?: boolean;
}) => {
  const lens = React.use(LensContext);
  if (!lens) {
    throw new Error(
      "MobileNavTabLens must be used inside <MobileNavLensProvider>",
    );
  }
  const { setExpanded } = lens;
  const shouldReduceMotion = useReducedMotion();

  React.useEffect(() => {
    if (!open) return;
    setExpanded(id, true);

    return () => {
      setExpanded(id, false);
    };
  }, [id, open, setExpanded]);

  const selected = lens.expanded ? lens.expanded === id : current;
  if (!selected) return null;

  return (
    <m.span
      aria-hidden
      className="vn-mobile-nav-lens absolute inset-0 -z-10 rounded-full"
      layoutId="mobile-nav-lens"
      transition={shouldReduceMotion ? INSTANT : LENS_SPRING}
    />
  );
};
