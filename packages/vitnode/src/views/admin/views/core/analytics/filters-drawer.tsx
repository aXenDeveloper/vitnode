import { CheckIcon, FunnelXIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { OptionChip } from "@/views/activity-logs/option-chip";

import type { AnalyticsFilter } from "./toolbar";

export const FiltersDrawer = ({
  compare,
  filters,
  id,
  onClear,
  onOpenChange,
  open,
  triggerRef,
}: {
  compare: React.ReactNode;
  filters: AnalyticsFilter[];
  id: string;
  /** Absent when no filter is on. */
  onClear?: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) => {
  const t = useTranslations("admin.analytics.toolbar");
  const headingId = React.useId();

  return (
    <Drawer onOpenChange={onOpenChange} open={open}>
      <DrawerContent finalFocus={triggerRef} id={id}>
        <DrawerHeader className="flex-row items-center justify-between gap-2 border-b pb-3 text-start">
          <DrawerTitle className="text-base font-semibold">
            {t("filters")}
          </DrawerTitle>
          {onClear ? (
            <Button onClick={onClear} size="sm" variant="ghost">
              <FunnelXIcon aria-hidden weight="duotone" />
              {t("clear")}
            </Button>
          ) : null}
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-5">
          {compare}
          {filters.map(({ id: filter, label, onSelect, options, value }) => (
            <section
              aria-labelledby={`${headingId}-${filter}`}
              className="flex flex-col gap-3"
              key={filter}
            >
              <h3 className="text-sm font-medium" id={`${headingId}-${filter}`}>
                {label}
              </h3>
              <div className="flex flex-wrap gap-2">
                {options.map(option => (
                  <OptionChip
                    isSelected={option.value === value}
                    key={option.value}
                    onSelect={() => {
                      onSelect(option.value);
                    }}
                  >
                    {option.label}
                  </OptionChip>
                ))}
              </div>
            </section>
          ))}
        </div>
        <DrawerFooter className="border-t pb-[max(env(safe-area-inset-bottom),1rem)]">
          <DrawerClose render={<Button className="h-11 w-full" />}>
            <CheckIcon aria-hidden />
            {t("done")}
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
};
