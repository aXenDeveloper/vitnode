import type { ReactElement, ReactNode } from "react";

import { DotsSixVerticalIcon } from "@phosphor-icons/react/ssr";

export const BLOCK_CATALOG_CARD_CLASS =
  "bg-card text-card-foreground flex w-full min-w-0 items-center gap-3 p-3 text-start";

export interface BlockCatalogCardEntry {
  description?: string | undefined;
  name: string;
}

export const BlockCatalogEntryCard = ({
  entry,
  icon,
}: {
  entry: BlockCatalogCardEntry;
  icon: ReactNode;
}): ReactElement => (
  <>
    <span
      aria-hidden="true"
      className="bg-muted text-foreground group-enabled/entry:group-hover/entry:bg-primary/10 group-enabled/entry:group-hover/entry:text-primary ease-fluid flex size-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-5"
    >
      {icon}
    </span>

    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-sm leading-relaxed font-medium">
        {entry.name}
      </span>

      {entry.description === undefined ? null : (
        <span className="text-muted-foreground line-clamp-2 text-xs leading-relaxed text-pretty wrap-anywhere">
          {entry.description}
        </span>
      )}
    </span>
    <DotsSixVerticalIcon
      aria-hidden
      className="text-muted-foreground group-enabled/entry:group-hover/entry:text-foreground ease-fluid size-4 shrink-0 transition-colors duration-150 motion-reduce:transition-none"
    />
  </>
);
