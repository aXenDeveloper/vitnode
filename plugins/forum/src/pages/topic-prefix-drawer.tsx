import type React from "react";

import { CheckIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";

import type { PrefixLabel } from "@/content/prefix";

import { PrefixBadge } from "./topic-prefix";

export const TopicPrefixDrawer = ({
  finalFocus,
  id,
  label,
  none,
  onChange,
  onOpenChange,
  open,
  options,
  value,
}: {
  finalFocus: React.RefObject<HTMLElement | null>;
  id: string;
  label: string;
  none: string;
  onChange: (prefix: null | PrefixLabel) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  options: readonly PrefixLabel[];
  value: null | PrefixLabel;
}) => (
  <Drawer onOpenChange={onOpenChange} open={open}>
    <DrawerContent
      aria-describedby={undefined}
      className="max-h-[85dvh]"
      finalFocus={finalFocus}
      id={id}
    >
      <DrawerHeader>
        <DrawerTitle>{label}</DrawerTitle>
      </DrawerHeader>
      <div className="overflow-y-auto overscroll-contain px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {[null, ...options].map(option => {
          const isSelected = option?.id === value?.id;

          return (
            <Button
              aria-pressed={isSelected}
              className="h-auto min-h-11 w-full text-start text-base whitespace-normal"
              key={option?.id ?? "none"}
              onClick={() => {
                onOpenChange(false);
                if (!isSelected) onChange(option);
              }}
              type="button"
              variant={isSelected ? "secondary" : "ghost"}
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                {option ? <PrefixBadge prefix={option} /> : none}
              </span>
              {isSelected ? <CheckIcon aria-hidden className="size-5" /> : null}
            </Button>
          );
        })}
      </div>
    </DrawerContent>
  </Drawer>
);
