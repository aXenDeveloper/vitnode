import { cn } from "cn";

import type { PetState } from "./states";

import { PET_CSS } from "./styles";

/** Share the SVG and its CSS without loading every pose on the 404 page. */
export const PetSvg = ({
  children,
  className,
  label,
  state,
}: {
  children: React.ReactNode;
  className?: string;
  label?: string;
  state: PetState;
}) => (
  <>
    <style href="vitnode-pet" precedence="vitnode-pet">
      {PET_CSS}
    </style>
    <svg
      aria-hidden={label ? undefined : true}
      aria-label={label}
      className={cn("vitnode-pet overflow-visible", className)}
      data-pet-state={state}
      fill="none"
      role={label ? "img" : undefined}
      viewBox="0 0 400 460"
      xmlns="http://www.w3.org/2000/svg"
    >
      {children}
    </svg>
  </>
);
