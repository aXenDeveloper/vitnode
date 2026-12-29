import {
  ArrowRightIcon,
  LightbulbIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

import { Button } from "./button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "./popover";

/** Localized copy and an optional next step for {@link Coachmark}. */
export interface CoachmarkProps {
  /** A task to start only when the reader explicitly chooses it. */
  action?: {
    /** Visible button text. */
    label: string;
    /** Runs after requesting dismissal. */
    onSelect: () => void;
  };
  /** Accessible name of the close button. */
  closeLabel: string;
  /** A short instruction for the adjacent control. */
  description: string;
  /** Heading that names the open panel. */
  title: string;
  /** Accessible name for the lightbulb button. */
  triggerLabel: string;
}

/**
 * An on-demand hint beside a control. Closing the hint keeps the trigger
 * available and never runs the optional action.
 * @example
 * <Coachmark triggerLabel="Layout tips" closeLabel="Close" title="Widgets"
 *   description="Drag widgets to change their order." />
 */
export const Coachmark = ({
  action,
  closeLabel,
  description,
  title,
  triggerLabel,
}: CoachmarkProps) => {
  const [open, setOpen] = React.useState(false);

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label={triggerLabel}
            className="text-muted-foreground aria-expanded:bg-muted aria-expanded:text-foreground"
            data-slot="coachmark-trigger"
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <LightbulbIcon aria-hidden className="size-4" weight="duotone" />
          </Button>
        }
      />
      <PopoverContent align="end" data-slot="coachmark" sideOffset={8}>
        <PopoverHeader className="gap-2">
          <div className="flex items-center gap-2">
            <LightbulbIcon
              aria-hidden
              className="text-primary size-5 shrink-0"
              weight="duotone"
            />
            <PopoverTitle className="flex-1">{title}</PopoverTitle>
            <Button
              aria-label={closeLabel}
              className="text-muted-foreground -me-1"
              onClick={() => setOpen(false)}
              size="icon-xs"
              type="button"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </div>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        {action && (
          <Button
            className="self-end"
            onClick={() => {
              setOpen(false);
              action.onSelect();
            }}
            size="sm"
            type="button"
          >
            <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
            {action.label}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
};
