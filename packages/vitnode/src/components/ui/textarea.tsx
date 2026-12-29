import {
  ArrowsInSimpleIcon,
  ArrowsOutSimpleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { ActionSwapIcon } from "./action-swap";
import { Button } from "./button";
import {
  textareaTextClassName,
  textFieldControlClassName,
} from "./field-styles";
import { TooltipWithContent } from "./tooltip";

type TextareaProps = React.ComponentProps<"textarea"> & {
  /** Show a button to switch between automatic and expanded height. */
  expandable?: boolean;
  /** Control the expanded state externally. */
  expanded?: boolean;
  /** Height in lines while expanded. Defaults to 16. */
  expandedRows?: number;
  /** Grow to this many lines before scrolling internally. Defaults to 10. */
  maxRows?: number;
  /** Starting height in lines. Defaults to `rows` or 3 when row sizing is enabled. */
  minRows?: number;
  /** Called with the requested state when the expand button is pressed. */
  onExpandedChange?: (expanded: boolean) => void;
};

const rowCount = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value)
    ? Math.max(1, Math.floor(value))
    : fallback;

const ResizeButton = ({
  controls,
  disabled,
  expanded,
  onToggle,
}: {
  controls: string;
  disabled?: boolean;
  expanded: boolean;
  onToggle: () => void;
}) => {
  const t = useTranslations("core.global.textarea");
  const action = expanded ? "collapse" : "expand";
  const label = t(action);
  // A keyboard activation starts a fresh swap with no entering layer.
  const [iconKey, setIconKey] = React.useState(0);

  return (
    <TooltipWithContent text={label}>
      <Button
        aria-controls={controls}
        aria-label={label}
        aria-pressed={expanded}
        className="pointer-coarse:size-8"
        disabled={disabled}
        onClick={event => {
          if (event.detail === 0) setIconKey(current => current + 1);
          onToggle();
        }}
        size="icon-xs"
        type="button"
        variant="ghost"
      >
        <ActionSwapIcon key={iconKey} value={action}>
          {expanded ? (
            <ArrowsInSimpleIcon aria-hidden className="size-4" />
          ) : (
            <ArrowsOutSimpleIcon aria-hidden className="size-4" />
          )}
        </ActionSwapIcon>
      </Button>
    </TooltipWithContent>
  );
};

/** Shared native control. Input groups supply their own edge and focus styles. @internal */
export const TextareaControl = ({
  className,
  grouped = false,
  id,
  rows,
  minRows,
  maxRows,
  expandable,
  expandedRows,
  expanded,
  onExpandedChange,
  style,
  ...props
}: TextareaProps & { grouped?: boolean }) => {
  const generatedId = React.useId();
  const [open, setOpen] = React.useState(false);
  const isExpanded = expanded ?? (!!expandable && open);
  const sized =
    expandable === true ||
    expanded !== undefined ||
    minRows !== undefined ||
    maxRows !== undefined;
  const min = rowCount(minRows, rowCount(rows, 3));
  const max = Math.max(min, rowCount(maxRows, 10));
  const large = Math.max(min, rowCount(expandedRows, 16));
  const fieldId = id ?? (expandable ? generatedId : undefined);

  // The line-height unit follows font size, wrapping and touch text metrics.
  // Include py-2 and the standalone control's two border edges in the border box.
  const height = (count: number) =>
    `calc(${count}lh + var(--spacing) * 4 + ${grouped ? 0 : 2}px)`;

  const input = (
    <textarea
      {...props}
      className={cn(
        grouped
          ? "flex-1 resize-none border-0 bg-transparent outline-none"
          : [
              textFieldControlClassName,
              "[&[readonly]]:bg-muted [&[readonly]]:shadow-none",
            ],
        textareaTextClassName,
        sized && "resize-none",
        expandable &&
          "pe-12 has-[+span_button:focus-visible]:transition-none! motion-safe:transition-[min-height,max-height,background-color,border-color,box-shadow] motion-safe:duration-200 motion-safe:ease-in-out",
        expandable &&
          grouped &&
          "group-has-[[data-align^=block]]/input-group:order-1",
        className,
      )}
      data-slot={grouped ? "input-group-control" : "textarea"}
      id={fieldId}
      rows={sized ? min : rows}
      style={
        sized
          ? {
              minHeight: height(isExpanded ? large : min),
              maxHeight: height(isExpanded ? large : max),
              ...style,
            }
          : style
      }
    />
  );

  // Keep the same native element when a boolean prop switches on and off.
  if (expandable === undefined || (grouped && !expandable)) return input;

  const toggle = expandable && (
    <ResizeButton
      controls={fieldId ?? generatedId}
      disabled={props.disabled}
      expanded={isExpanded}
      onToggle={() => {
        if (expanded === undefined) setOpen(!isExpanded);
        onExpandedChange?.(!isExpanded);
      }}
    />
  );

  // Keep the textarea a direct child so the group's auto height and addons work.
  if (grouped) {
    return (
      <>
        {input}
        <span className="relative top-1.5 z-1 -ms-10 flex w-10 shrink-0 justify-center self-start group-has-[[data-align^=block]]/input-group:h-0 group-has-[[data-align^=block]]/input-group:self-end">
          {toggle}
        </span>
      </>
    );
  }

  return (
    <div className="relative w-full min-w-0">
      {input}
      {toggle && <span className="absolute end-1.5 top-1.5">{toggle}</span>}
    </div>
  );
};

/**
 * A multi-line input that grows with its content. Set `minRows`, `maxRows` or
 * `expandable` for row limits. Without them, CSS controls the height.
 * @example <Textarea aria-label="Reply" expandable minRows={3} maxRows={8} />
 */
export const Textarea = (props: TextareaProps) => (
  <TextareaControl {...props} />
);
