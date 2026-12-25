import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { XIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";

/** What the message being written answers, changes or is about, above the text. */
export const ComposerBar = ({
  cancelLabel,
  icon: Icon,
  onCancel,
  preview,
  title,
}: {
  cancelLabel: string;
  icon: PhosphorIcon;
  onCancel: () => void;
  preview?: string;
  title: string;
}) => (
  <div className="flex min-w-0 items-center gap-2 border-b px-3 py-1.5">
    <Icon
      aria-hidden
      className="text-muted-foreground size-4 shrink-0 rtl:-scale-x-100"
    />
    <div className="min-w-0 flex-1 text-xs">
      <p className="truncate font-medium">{title}</p>
      {preview && <p className="text-muted-foreground truncate">{preview}</p>}
    </div>
    <TooltipWithContent text={cancelLabel}>
      <Button
        aria-label={cancelLabel}
        onClick={onCancel}
        size="icon-xs"
        variant="ghost"
      >
        <XIcon aria-hidden />
      </Button>
    </TooltipWithContent>
  </div>
);
