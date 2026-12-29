import type React from "react";

import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import { TooltipWithContent } from "@/components/ui/tooltip";

/** An icon button with a tooltip that opens the surrounding `Dialog`. */
export const IconDialogTrigger = ({
  "aria-label": label,
  children,
  size = "icon-sm",
  tooltip,
}: {
  "aria-label"?: string;
  children: React.ReactNode;
  size?: "icon" | "icon-sm" | "icon-xs";
  tooltip: string;
}) => (
  <TooltipWithContent text={tooltip}>
    <DialogTrigger
      render={
        <Button aria-label={label ?? tooltip} size={size} variant="ghost" />
      }
    >
      {children}
    </DialogTrigger>
  </TooltipWithContent>
);
