import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";
import React from "react";

import { SlidingNumber } from "./sliding-number";

/** How long a track press glides the thumb to its new spot, in ms. */
const GLIDE_MS = 200;

/**
 * A range input with one thumb, or two for a range (Base UI `Slider`).
 *
 * Pressing the track glides the thumb and fill to the new value; dragging and
 * the arrow keys move them instantly, so the thumb never lags behind the
 * pointer. The thumb grows while it is dragged. Motion is dropped when the
 * user prefers reduced motion.
 *
 * Pass an array to `value` or `defaultValue` for one thumb per entry. Name it
 * with `aria-label`, or with `aria-labelledby` pointing at a visible label;
 * `aria-describedby` reaches every thumb too. `aria-invalid` turns the fill
 * and thumbs red.
 *
 * @example
 * <Slider aria-label="Volume" defaultValue={40} showValue />
 * <Slider aria-label="Price" defaultValue={[20, 80]} format={{ style: "currency", currency: "USD" }} />
 */
function Slider<Value extends number | readonly number[]>({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  orientation = "horizontal",
  format,
  locale,
  showValue = false,
  onValueChange,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  ...props
}: SliderPrimitive.Root.Props<Value> & {
  /**
   * Shows the thumb's value in a bubble above it while the thumb is hovered,
   * focused with the keyboard or dragged. Uses `format` and `locale`.
   * @default false
   */
  showValue?: boolean;
}) {
  const thumbCount = React.useMemo(() => {
    const current = value ?? defaultValue;
    if (Array.isArray(current)) return current.length;

    return typeof current === "number" ? 1 : 2;
  }, [value, defaultValue]);
  const formatter = React.useMemo(
    () => (showValue ? new Intl.NumberFormat(locale, format) : undefined),
    [showValue, locale, format],
  );
  const [gliding, setGliding] = React.useState(false);
  const glideTimeout = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(glideTimeout.current), []);

  const vertical = orientation === "vertical";

  return (
    <SliderPrimitive.Root
      className={cn(
        "group/slider data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full",
        className,
      )}
      data-gliding={gliding ? "" : undefined}
      data-slot="slider"
      defaultValue={defaultValue}
      format={format}
      locale={locale}
      max={max}
      min={min}
      onValueChange={(next, details) => {
        // Only a track press jumps far enough to need a glide. Drag and keys
        // must follow the input frame by frame.
        clearTimeout(glideTimeout.current);
        const glide = details.reason === "track-press";
        setGliding(glide);
        if (glide) {
          glideTimeout.current = setTimeout(() => {
            setGliding(false);
          }, GLIDE_MS);
        }
        onValueChange?.(next, details);
      }}
      orientation={orientation}
      thumbAlignment="edge"
      value={value}
      {...props}
    >
      <SliderPrimitive.Control
        className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col"
        data-slot="slider-control"
      >
        <SliderPrimitive.Track
          className="bg-foreground/10 relative grow overflow-hidden rounded-full select-none data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1"
          data-slot="slider-track"
        >
          <SliderPrimitive.Indicator
            className="bg-primary group-aria-invalid/slider:bg-destructive ease-fluid rounded-full select-none group-data-gliding/slider:transition-[width,height,inset-inline-start,bottom] group-data-gliding/slider:duration-200 data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full motion-reduce:transition-none!"
            data-slot="slider-range"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbCount }, (_, index) => (
          <SliderPrimitive.Thumb
            // Base UI names and describes the range inputs from the thumb,
            // not the root.
            aria-describedby={ariaDescribedBy}
            aria-label={ariaLabel}
            className="group/thumb bg-primary-foreground ring-foreground/10 ease-fluid group-aria-invalid/slider:ring-destructive hover:ring-foreground/20 has-focus-visible:outline-ring data-dragging:ring-primary/30 relative block size-4 shrink-0 cursor-grab rounded-full shadow-xs ring-1 transition-[color,box-shadow,scale] duration-150 select-none group-data-gliding/slider:transition-[color,box-shadow,scale,inset-inline-start,bottom] group-data-gliding/slider:duration-200 after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-1/2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 data-disabled:pointer-events-none data-disabled:opacity-50 data-dragging:cursor-grabbing motion-safe:data-dragging:scale-110 motion-reduce:transition-none! pointer-coarse:size-5"
            data-slot="slider-thumb"
            index={index}
            key={index}
          >
            {formatter && (
              <span
                aria-hidden="true"
                className={cn(
                  "bg-foreground text-background ease-fluid pointer-events-none absolute z-10 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap tabular-nums opacity-0 shadow-lg transition-[opacity,scale] duration-100 group-hover/thumb:opacity-100 group-hover/thumb:duration-150 group-has-focus-visible/thumb:opacity-100 group-has-focus-visible/thumb:duration-150 group-data-disabled/thumb:hidden group-data-dragging/thumb:opacity-100 group-data-dragging/thumb:duration-150 motion-safe:scale-90 motion-safe:group-hover/thumb:scale-100 motion-safe:group-has-focus-visible/thumb:scale-100 motion-safe:group-data-dragging/thumb:scale-100",
                  vertical
                    ? "start-full top-1/2 ms-3 origin-left -translate-y-1/2 rtl:origin-right"
                    : "bottom-full left-1/2 mb-3 origin-bottom -translate-x-1/2",
                )}
                data-slot="slider-value"
              >
                <SliderPrimitive.Value render={<span />}>
                  {(_, values) => (
                    <SlidingNumber
                      formatter={formatter}
                      value={values[index]}
                    />
                  )}
                </SliderPrimitive.Value>
              </span>
            )}
          </SliderPrimitive.Thumb>
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
