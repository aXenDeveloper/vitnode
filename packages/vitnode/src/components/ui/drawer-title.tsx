import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cn } from "cn";

/** The drawer's accessible title. */
export function DrawerTitle({
  className,
  ...props
}: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      className={cn(
        "text-foreground text-base font-semibold text-balance wrap-anywhere",
        className,
      )}
      data-slot="drawer-title"
      {...props}
    />
  );
}
