import { Button, type ButtonProps } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

/** An icon button with a tooltip, which names it unless `aria-label` says more. */
export const IconAction = ({
  "aria-label": label,
  size = "icon",
  tooltip,
  variant = "ghost",
  ...props
}: Omit<ButtonProps, "size"> & {
  size?: "icon" | "icon-sm" | "icon-xs";
  tooltip: string;
}) => (
  <TooltipWithContent text={tooltip}>
    <Button
      {...props}
      aria-label={label ?? tooltip}
      size={size}
      variant={variant}
    />
  </TooltipWithContent>
);
