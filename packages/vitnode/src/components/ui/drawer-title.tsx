import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cn } from "cn";

/** The drawer's accessible title. */
export function DrawerTitle({
  className,
  ...props
}: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      className={cn("text-foreground font-medium", className)}
      data-slot="drawer-title"
      {...props}
    />
  );
}
