import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { fieldGroupClassName } from "@/components/ui/field-styles";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export const filterFieldClassName = `${fieldGroupClassName} flex min-h-9 flex-wrap items-center gap-1 p-1 pointer-coarse:min-h-11`;

export const FilterLinkButton = ({
  ariaLabel,
  children,
  onClick,
}: {
  ariaLabel?: string;
  children: React.ReactNode;
  onClick: () => void;
}) => (
  <button
    aria-label={ariaLabel}
    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring relative rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:min-w-11"
    onClick={onClick}
    type="button"
  >
    {children}
  </button>
);

export const FilterGroup = ({
  children,
  label,
  onReset,
}: {
  children: React.ReactNode;
  label: string;
  onReset?: () => void;
}) => {
  const t = useTranslations("core.search.filters");
  const labelId = React.useId();

  return (
    <fieldset
      aria-labelledby={labelId}
      className="flex min-w-0 shrink-0 flex-col gap-1 p-2.5"
    >
      <div className="flex min-h-6 items-center justify-between gap-2 px-2 pointer-coarse:min-h-11">
        <span className="text-foreground text-sm font-semibold" id={labelId}>
          {label}
        </span>
        {onReset && (
          <FilterLinkButton
            ariaLabel={`${t("reset")} ${label}`}
            onClick={onReset}
          >
            {t("reset")}
          </FilterLinkButton>
        )}
      </div>
      {children}
    </fieldset>
  );
};

/** An "Add" button that opens a searchable list of options. */
export const FilterPicker = ({
  autoFocus,
  label,
  renderOptions,
  searchLabel,
}: {
  autoFocus?: boolean;
  label: string;
  renderOptions: (picker: {
    close: () => void;
    open: boolean;
    term: string;
  }) => React.ReactNode;
  searchLabel: string;
}) => {
  const [open, setOpen] = React.useState(false);
  const [term, setTerm] = React.useState("");
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setTerm("");
  };

  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverTrigger
        render={
          <button
            className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring relative flex min-h-7 flex-1 items-center gap-1 rounded-sm px-1 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11 pointer-coarse:min-w-11 [&_svg_path[opacity]]:hidden"
            type="button"
          />
        }
      >
        <PlusIcon aria-hidden className="size-4" />
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-0 p-0"
      >
        <div className="p-2 pb-1">
          <InputGroup>
            <InputGroupAddon>
              <MagnifyingGlassIcon
                aria-hidden
                className="size-4"
                weight="duotone"
              />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={searchLabel}
              autoComplete="off"
              autoFocus={autoFocus}
              data-1p-ignore
              onChange={event => setTerm(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") event.preventDefault();
                if (event.key === "Escape" && term) {
                  event.preventDefault();
                  event.stopPropagation();
                  setTerm("");
                }
              }}
              placeholder={searchLabel}
              spellCheck={false}
              type="search"
              value={term}
            />
          </InputGroup>
        </div>
        <div className="flex max-h-72 min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1">
          {renderOptions({ close: () => onOpenChange(false), open, term })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
