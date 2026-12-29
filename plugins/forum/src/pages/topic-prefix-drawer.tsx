import { CheckIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";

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
  onChange: (choice: string) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  options: readonly string[];
  value: string;
}) => (
  <Drawer open={open} onOpenChange={onOpenChange}>
    <DrawerContent
      finalFocus={finalFocus}
      id={id}
      className="max-h-[85dvh]"
      aria-describedby={undefined}
    >
      <DrawerHeader>
        <DrawerTitle>{label}</DrawerTitle>
      </DrawerHeader>
      <div className="overflow-y-auto overscroll-contain px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
        {["", ...options].map(option => (
          <Button
            type="button"
            variant={option === value ? "secondary" : "ghost"}
            className="h-auto min-h-11 w-full text-start text-base whitespace-normal"
            aria-pressed={option === value}
            key={option}
            onClick={() => {
              onOpenChange(false);
              if (option !== value) onChange(option);
            }}
          >
            <span className="min-w-0 flex-1 wrap-anywhere">
              {option || none}
            </span>
            {option === value ? (
              <CheckIcon aria-hidden className="size-5" />
            ) : null}
          </Button>
        ))}
      </div>
    </DrawerContent>
  </Drawer>
);
