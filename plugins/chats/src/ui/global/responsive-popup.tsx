import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@vitnode/core/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@vitnode/core/components/ui/popover";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useIsMobile } from "@vitnode/core/hooks/use-mobile";
import React from "react";

/** Extra content behind a button: a popover beside it, or a bottom drawer on phones. */
export const ResponsivePopup = ({
  children,
  description,
  title,
  tooltip,
  trigger,
}: {
  children: (close: () => void) => React.ReactNode;
  description: string;
  title: string;
  /** For an icon-only trigger. */
  tooltip?: string;
  /** A `Button` with its content. */
  trigger: React.ReactElement;
}) => {
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  const close = () => {
    setOpen(false);
  };

  if (isMobile) {
    return (
      <Drawer onOpenChange={setOpen} open={open}>
        <DrawerTrigger render={trigger} />
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription>{description}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto overscroll-contain px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {children(close)}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  const button = <PopoverTrigger render={trigger} />;

  return (
    <Popover onOpenChange={setOpen} open={open}>
      {tooltip ? (
        <TooltipWithContent text={tooltip}>{button}</TooltipWithContent>
      ) : (
        button
      )}
      <PopoverContent
        align="end"
        className="flex max-h-[min(32rem,var(--available-height))] w-80 max-w-[calc(100vw-2rem)] flex-col"
      >
        <PopoverHeader>
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1">
          {children(close)}
        </div>
      </PopoverContent>
    </Popover>
  );
};
