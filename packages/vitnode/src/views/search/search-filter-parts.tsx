import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export const FilterLinkButton = ({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) => (
  <button
    className="text-muted-foreground hover:text-foreground focus-visible:ring-ring relative rounded text-xs font-medium focus-visible:ring-2 focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3"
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
    <fieldset aria-labelledby={labelId} className="flex min-w-0 flex-col gap-1">
      <div className="flex items-center justify-between gap-2 px-2 pb-1">
        <span className="text-foreground text-sm font-semibold" id={labelId}>
          {label}
        </span>
        {onReset && (
          <FilterLinkButton onClick={onReset}>{t("reset")}</FilterLinkButton>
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
            className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring relative flex h-7 items-center gap-1 rounded-full px-2 text-sm focus-visible:ring-2 focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2 [&_svg_path[opacity]]:hidden"
            type="button"
          />
        }
      >
        <PlusIcon aria-hidden className="size-4" />
        {label}
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-0 p-0">
        <label className="relative flex items-center border-b">
          <span className="sr-only">{searchLabel}</span>
          <MagnifyingGlassIcon
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute start-3 size-4"
            weight="duotone"
          />
          <input
            autoComplete="off"
            autoFocus={autoFocus}
            className="h-11 w-full bg-transparent ps-9 pe-3 text-base outline-none"
            data-1p-ignore
            onChange={event => setTerm(event.target.value)}
            placeholder={searchLabel}
            spellCheck={false}
            type="search"
            value={term}
          />
        </label>
        <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto p-1">
          {renderOptions({ close: () => onOpenChange(false), open, term })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
