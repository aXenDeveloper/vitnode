import { cn } from "cn";
import { encode } from "uqr";

/**
 * A QR code drawn in the browser as an SVG, so a secret inside `value` never
 * goes through an image service. Dark modules on a white plate in both themes:
 * scanners need the contrast.
 */
export const QrCode = ({
  className,
  label,
  value,
}: {
  className?: string;
  /** Accessible name of the image. */
  label: string;
  value: string;
}) => {
  const { data, size } = encode(value, { border: 2, ecc: "M" });
  let path = "";
  for (const [y, row] of data.entries()) {
    for (const [x, dark] of row.entries()) {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }
  }

  return (
    <svg
      aria-label={label}
      className={cn("rounded-lg bg-white text-black", className)}
      role="img"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${size} ${size}`}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
};
