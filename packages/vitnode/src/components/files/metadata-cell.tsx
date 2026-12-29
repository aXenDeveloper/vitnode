import { BracketsCurlyIcon } from "@phosphor-icons/react/ssr";

import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";

export const MetadataCell = ({
  emptyLabel,
  metadata,
  title,
}: {
  emptyLabel: string;
  metadata: Record<string, unknown>;
  title: string;
}) => {
  const keys = Object.keys(metadata ?? {});

  if (keys.length === 0) {
    return <span className="text-muted-foreground">{emptyLabel}</span>;
  }

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${title} (${keys.length})`}
        nativeButton={false}
        render={
          <Badge
            className="cursor-pointer gap-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            variant="secondary"
          />
        }
      >
        <BracketsCurlyIcon aria-hidden />
        {keys.length}
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <PopoverTitle>{title}</PopoverTitle>
        <pre
          aria-label={title}
          className="bg-muted focus-visible:outline-ring max-h-72 overflow-auto overscroll-contain rounded-md p-3 text-sm wrap-anywhere whitespace-pre-wrap focus-visible:outline-2"
          role="region"
          tabIndex={0}
        >
          {JSON.stringify(metadata, null, 2)}
        </pre>
      </PopoverContent>
    </Popover>
  );
};
