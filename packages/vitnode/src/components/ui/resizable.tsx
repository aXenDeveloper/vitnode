import { cn } from "cn";
import React from "react";
import * as ResizablePrimitive from "react-resizable-panels";

const resizeTargetMinimumSize = { coarse: 24, fine: 12 };

/**
 * A row or column of resizable panels. Give the parent a height.
 * Dragging, keyboard adjustments and resets update the panel sizes immediately.
 *
 * @example
 * <ResizablePanelGroup>
 *   <ResizablePanel defaultSize="35%" minSize="20%" collapsible>Files</ResizablePanel>
 *   <ResizableHandle aria-label="Resize files" withHandle />
 *   <ResizablePanel>Editor</ResizablePanel>
 * </ResizablePanelGroup>
 */
const ResizablePanelGroup = ({
  className,
  ...props
}: ResizablePrimitive.GroupProps) => (
  <ResizablePrimitive.Group
    className={cn(
      // The primitive sets data-resizing during initial measurement and dragging.
      "min-h-0 min-w-0 data-resizing:select-none data-resizing:[&>[data-panel]]:pointer-events-none",
      className,
    )}
    data-slot="resizable-panel-group"
    resizeTargetMinimumSize={resizeTargetMinimumSize}
    {...props}
  />
);

/** A scrollable panel. A zero-size collapsed panel leaves the tab order. */
const ResizablePanel = ({
  collapsible,
  inert,
  onResize,
  ...props
}: ResizablePrimitive.PanelProps) => {
  const [hidden, setHidden] = React.useState(false);

  return (
    <ResizablePrimitive.Panel
      {...props}
      collapsible={collapsible}
      data-slot="resizable-panel"
      inert={collapsible && hidden ? true : inert}
      onResize={
        collapsible
          ? (size, id, previous) => {
              setHidden(size.asPercentage === 0);
              onResize?.(size, id, previous);
            }
          : onResize
      }
    />
  );
};

/** A keyboard-accessible divider. Name the panel it resizes with `aria-label`. */
const ResizableHandle = ({
  withHandle,
  className,
  onKeyDownCapture,
  ...props
}: ResizablePrimitive.SeparatorProps & {
  /** Show a raised grip in the middle of the divider. Defaults to false. */
  withHandle?: boolean;
}) => (
  <ResizablePrimitive.Separator
    {...props}
    className={cn(
      "group/resizable-handle bg-border ease-fluid relative z-1 flex items-center justify-center outline-none select-none focus-visible:transition-none motion-safe:transition-colors motion-safe:duration-150",
      "aria-[orientation=horizontal]:h-px aria-[orientation=vertical]:w-px",
      "data-[separator=hover]:bg-foreground/25 data-[separator=active]:bg-foreground/25 focus-visible:bg-foreground/25 motion-safe:data-[separator=hover]:delay-120 forced-colors:bg-[CanvasText]",
      "focus-visible:after:outline-ring after:absolute after:rounded-sm focus-visible:after:outline-2 focus-visible:after:-outline-offset-2",
      "aria-[orientation=vertical]:after:h-full aria-[orientation=vertical]:after:w-3 pointer-coarse:aria-[orientation=vertical]:after:w-6",
      "aria-[orientation=horizontal]:after:h-3 aria-[orientation=horizontal]:after:w-full pointer-coarse:aria-[orientation=horizontal]:after:h-6",
      className,
    )}
    data-slot="resizable-handle"
    onKeyDownCapture={event => {
      onKeyDownCapture?.(event);
      if (
        event.defaultPrevented ||
        !event.shiftKey ||
        !event.key.startsWith("Arrow")
      )
        return;

      // Let the primitive apply its normal step twice, including constraints
      // and snap points. The extra step stays local to this separator.
      event.currentTarget.dispatchEvent(
        new KeyboardEvent("keydown", { key: event.key, cancelable: true }),
      );
    }}
  >
    {withHandle && (
      <span
        aria-hidden
        className="bg-card ring-input pointer-events-none absolute h-7 w-2 rounded-full shadow-xs ring-1 group-aria-[orientation=horizontal]/resizable-handle:rotate-90 pointer-coarse:h-9 pointer-coarse:w-2.5"
      />
    )}
  </ResizablePrimitive.Separator>
);

export { ResizableHandle, ResizablePanel, ResizablePanelGroup };
