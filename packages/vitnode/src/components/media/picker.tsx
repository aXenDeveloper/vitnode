import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

import type { MediaPickerOptions } from "./model";

import { MediaFinder } from "./finder";
import { useMediaText } from "./labels";

export interface MediaPickerProps extends MediaPickerOptions {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Select compatible stored files in the caller's session. Load on demand. */
export const MediaPicker = ({
  open,
  onOpenChange,
  ...options
}: MediaPickerProps) => {
  const t = useMediaText();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] gap-2 p-2 sm:max-w-6xl sm:p-4">
        <DialogTitle className="px-2 pt-2">
          {t(options.multiple ? "select" : "pick")}
        </DialogTitle>
        <DialogDescription className="px-2">{t("pickHint")}</DialogDescription>
        {open && (
          <MediaFinder
            admin={options.admin}
            picker={{
              ...options,
              onSelect: files => {
                if (!files.length) return;
                options.onSelect(files);
                onOpenChange(false);
              },
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};
