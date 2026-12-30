import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import React from "react";

import { Button } from "./button";
import { CardFooter } from "./card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./collapsible";

/**
 * A card footer whose button opens more panels below it. Place it last in a
 * Card and pass a CardContent or CardPanel as `children`. They mount on open.
 */
export const CardDisclosure = ({
  action,
  children,
  label,
  onOpenChange,
}: {
  /** A control at the end of the footer row. */
  action?: React.ReactNode;
  children: React.ReactNode;
  /** Names what the button shows. */
  label: React.ReactNode;
  onOpenChange?: (open: boolean) => void;
}) => (
  <Collapsible onOpenChange={onOpenChange}>
    <CardFooter className="justify-between">
      <CollapsibleTrigger
        render={
          <Button
            className="group/card-disclosure text-muted-foreground -ms-2"
            size="sm"
            type="button"
            variant="ghost"
          />
        }
      >
        {label}
        <CaretDownIcon
          aria-hidden
          className="ease-fluid transition-transform duration-(--motion-collapse) group-aria-expanded/card-disclosure:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      {action}
    </CardFooter>
    <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-(--motion-collapse) data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
      {/* Room for the panel's outline, which the clipping would cut. */}
      <div className="p-px">{children}</div>
    </CollapsibleContent>
  </Collapsible>
);
