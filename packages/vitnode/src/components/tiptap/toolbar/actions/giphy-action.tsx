import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { GifIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { useEditorConfig } from "@/components/editor-provider";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";

import { GiphyPickerSkeleton } from "./giphy/giphy-picker-skeleton";

const GiphyPicker = React.lazy(async () =>
  import("./giphy/giphy-picker").then(module => ({
    default: module.GiphyPicker,
  })),
);

/** The GIF button. Hidden until the app config has a GIPHY API key. */
export const GiphyAction = () => {
  const t = useTranslations("core.global.editor.giphy");
  const { giphy } = useEditorConfig();
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);

  if (!giphy?.apiKey) return null;

  const trigger = (
    <Button aria-label={t("title")} size="icon-sm" variant="ghost" />
  );
  const icon = <GifIcon aria-hidden weight="duotone" />;
  const picker = (
    <React.Suspense fallback={<GiphyPickerSkeleton />}>
      <GiphyPicker
        apiKey={giphy.apiKey}
        onSelect={() => setOpen(false)}
        rating={giphy.rating}
      />
    </React.Suspense>
  );

  return isMobile ? (
    <Drawer onOpenChange={setOpen} open={open}>
      <DrawerTrigger render={trigger}>{icon}</DrawerTrigger>
      {/* Keeps the results above the on-screen keyboard while searching. */}
      <DrawerPrimitive.VirtualKeyboardProvider>
        <DrawerContent className="mb-(--drawer-keyboard-inset,0px) data-[swipe-direction=down]:max-h-[calc(80%-var(--drawer-keyboard-inset,0px))]">
          <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
          {picker}
        </DrawerContent>
      </DrawerPrimitive.VirtualKeyboardProvider>
    </Drawer>
  ) : (
    <Popover onOpenChange={setOpen} open={open}>
      <TooltipWithContent text={t("label")}>
        <PopoverTrigger render={trigger}>{icon}</PopoverTrigger>
      </TooltipWithContent>
      <PopoverContent
        aria-label={t("title")}
        className="w-88 gap-0 overflow-hidden p-0"
      >
        {picker}
      </PopoverContent>
    </Popover>
  );
};
