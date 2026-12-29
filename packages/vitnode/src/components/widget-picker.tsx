import type { ReactElement, ReactNode } from "react";

import {
  DotsSixVerticalIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useId, useRef } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { TooltipWithContent } from "@/components/ui/tooltip";

export const WIDGET_OPTION_CLASS =
  "bg-card text-card-foreground dark:bg-popover dark:text-popover-foreground flex w-full min-w-0 items-center gap-2.5 p-3 text-start";

interface WidgetOption {
  description?: string | undefined;
  name: string;
}

/** Shared contents of a draggable picker row and its drag preview. */
export const WidgetOptionBody = ({
  entry,
  icon,
}: {
  entry: WidgetOption;
  icon: ReactNode;
}): ReactElement => (
  <>
    <span
      aria-hidden="true"
      className="bg-primary/10 text-primary ease-fluid group-enabled/entry:group-hover/entry:bg-primary/15 flex size-9 shrink-0 items-center justify-center rounded-md transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-4"
    >
      {icon}
    </span>

    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-sm leading-5 font-medium text-pretty wrap-anywhere">
        {entry.name}
      </span>

      {entry.description === undefined ? null : (
        <span className="text-muted-foreground text-sm leading-snug text-pretty wrap-anywhere">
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

/** Search the widget catalog and keep focus in the field after clearing. */
export const WidgetPickerSearch = ({
  clearLabel,
  label,
  query,
  setQuery,
}: {
  clearLabel: string;
  label: string;
  query: string;
  setQuery: (value: string) => void;
}) => {
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <label className="sr-only" htmlFor={searchId}>
        {label}
      </label>

      <InputGroup className="pointer-coarse:min-h-11">
        <InputGroupInput
          id={searchId}
          enterKeyHint="search"
          onChange={event => {
            setQuery(event.target.value);
          }}
          placeholder={label}
          ref={inputRef}
          type="search"
          value={query}
        />
        <InputGroupAddon>
          <MagnifyingGlassIcon aria-hidden weight="duotone" />
        </InputGroupAddon>
        {query.length > 0 && (
          <InputGroupAddon align="inline-end">
            <TooltipWithContent text={clearLabel}>
              <InputGroupButton
                aria-label={clearLabel}
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                size="icon-sm"
              >
                <XIcon aria-hidden />
              </InputGroupButton>
            </TooltipWithContent>
          </InputGroupAddon>
        )}
      </InputGroup>
    </>
  );
};
