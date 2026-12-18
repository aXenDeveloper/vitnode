import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import { useTranslations } from "use-intl";

/** The mobile topic rail, loaded when the reader requests Details. */
export const TopicDetailsDrawer = ({
  children,
  finalFocus,
  id,
  onOpenChange,
  open,
}: {
  children: React.ReactNode;
  finalFocus: React.RefObject<HTMLElement | null>;
  id: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail.rail");

  return (
    <Drawer onOpenChange={onOpenChange} open={open}>
      <DrawerContent className="max-h-[85dvh]" finalFocus={finalFocus} id={id}>
        <DrawerHeader>
          <DrawerTitle>{t("details_title")}</DrawerTitle>
          <DrawerDescription className="sr-only">
            {t("details_desc")}
          </DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto overscroll-contain px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
};
