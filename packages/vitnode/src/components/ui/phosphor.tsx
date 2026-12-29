import type { PhosphorIconWeight } from "@vitnode/api/lib/emoji-icon";
import type { ComponentPropsWithRef } from "react";

export interface PhosphorIconData {
  name: string;
  /** Duotone SVG paths, with the translucent path first when present. */
  node: readonly string[];
  /** The Regular path, only when it differs from the last Duotone path. */
  regular?: string;
}

type IconProps = Omit<ComponentPropsWithRef<"svg">, "size"> & {
  size?: number | string;
};

/**
 * Render only paths from the packaged assets, including during SSR: Duotone by
 * default, or Regular (the outline without the translucent fill).
 */
export const renderIcon = (
  { name, node, regular }: PhosphorIconData,
  { className, children, size = 24, ...props }: IconProps,
  weight: PhosphorIconWeight = "duotone",
) => (
  <svg
    aria-hidden={
      props["aria-label"] || props["aria-labelledby"] || props.role === "img"
        ? undefined
        : true
    }
    className={`phosphor phosphor-${name}${className ? " " + className : ""}`}
    fill="currentColor"
    height={size}
    viewBox="0 0 256 256"
    width={size}
    xmlns="http://www.w3.org/2000/svg"
    {...props}
  >
    {weight === "duotone" && node.length === 2 && (
      <path d={node[0]} opacity={0.2} />
    )}
    <path
      d={weight === "regular" && regular ? regular : node[node.length - 1]}
    />
    {children}
  </svg>
);
