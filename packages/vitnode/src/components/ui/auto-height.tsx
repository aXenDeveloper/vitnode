import React from "react";

/**
 * Animates its height to fit its children - and to `0` when `open` is false -
 * so a result list grows and shrinks instead of jumping. Measures with a
 * `ResizeObserver`; reduced motion snaps.
 */
export const AutoHeight = ({
  children,
  instant = false,
  open = true,
}: {
  children: React.ReactNode;
  /** Skip resizing motion for keyboard navigation. */
  instant?: boolean;
  open?: boolean;
}) => {
  const innerRef = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState<null | number>(null);

  React.useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setHeight(entry.borderBoxSize[0]?.blockSize ?? 0);
    });
    observer.observe(inner);

    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="overflow-hidden transition-[height] duration-180 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
      style={{
        height: open ? (height ?? "auto") : 0,
        transition: instant ? "none" : undefined,
      }}
    >
      <div ref={innerRef}>{children}</div>
    </div>
  );
};
