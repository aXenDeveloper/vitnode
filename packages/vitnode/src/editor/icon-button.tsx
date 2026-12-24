import type { ComponentProps, ReactElement } from "react";

import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

export const EditorIconButton = ({
  label,
  tooltip = label,
  ...props
}: Omit<ComponentProps<typeof Button>, "aria-label"> & {
  label: string;
  tooltip?: string;
}): ReactElement => (
  <TooltipWithContent text={tooltip}>
    <Button
      aria-label={label}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    />
  </TooltipWithContent>
);
