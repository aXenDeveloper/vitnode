import { CheckIcon } from "@phosphor-icons/react/ssr";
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
          <button
            type="button"
            className="hover:bg-muted active:bg-muted flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-start text-base"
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
          </button>
        ))}
      </div>
    </DrawerContent>
  </Drawer>
);
