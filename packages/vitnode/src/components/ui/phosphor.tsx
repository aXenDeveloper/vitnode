import type { ComponentPropsWithRef, ReactElement } from "react";

export interface PhosphorIconData {
  name: string;
  /** Duotone SVG paths, with the translucent path first when present. */
  node: readonly string[];
}

type IconProps = Omit<ComponentPropsWithRef<"svg">, "size"> & {
  size?: number | string;
};
export type PhosphorIcon = (props: IconProps) => ReactElement;

/** Render only paths from the packaged Duotone assets, including during SSR. */
export const renderIcon = (
  { name, node }: PhosphorIconData,
  { className, children, size = 24, ...props }: IconProps,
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
    {node.length === 2 && <path d={node[0]} opacity={0.2} />}
    <path d={node[node.length - 1]} />
    {children}
  </svg>
);
