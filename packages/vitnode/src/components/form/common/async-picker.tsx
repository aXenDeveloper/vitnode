import React from "react";
import { useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { PickerTrigger } from "@/components/ui/picker-trigger";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useAsyncOptions } from "@/hooks/use-async-options";

/** Anything this picker can offer: an identity and whatever renders it. */
export interface AsyncPickerOption {
  id: number;
}

export function AsyncPicker<TOption extends AsyncPickerOption>({
  "aria-describedby": ariaDescribedBy,
  className,
  closeOnSelect = true,
  disabled,
  emptyLabel,
  id,
  invalid,
  onSelect,
  renderOption,
  search,
  searchPlaceholder,
  selectedIds = [],
  trigger,
}: {
  "aria-describedby"?: string;
  className?: string;
  /** Set to `false` to keep the list open while several options are picked. */
  closeOnSelect?: boolean;
  disabled?: boolean;
  emptyLabel?: string;
  /** The trigger's id. An element with the id `${id}-label` names it, next to the picked value. */
  id?: string;
  invalid?: boolean;
  onSelect: (option: TOption) => void;
  renderOption: (option: TOption) => React.ReactNode;
  search: (value: string) => Promise<TOption[]>;
  searchPlaceholder?: string;
  selectedIds?: number[];
  trigger: React.ReactNode;
}) {
  const t = useTranslations("core.global");
  const [open, setOpen] = React.useState(false);
  const { hasFailed, isSearching, options, ...picker } =
    useAsyncOptions(search);
  const selected = new Set(selectedIds);

  return (
    <Popover
      onOpenChange={next => {
        setOpen(next);
        if (next) picker.open();
      }}
      open={open}
    >
      <PickerTrigger
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid}
        aria-labelledby={id ? `${id}-label ${id}-value` : undefined}
        className={className}
        disabled={disabled}
        id={id}
      >
        <span className="contents" id={id ? `${id}-value` : undefined}>
          {trigger}
        </span>
      </PickerTrigger>

      <PopoverContent
        align="start"
        className="w-(--anchor-width) min-w-56 rounded-lg p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            onValueChange={picker.search}
            placeholder={searchPlaceholder ?? t("search_placeholder")}
          />
          <CommandList>
            {isSearching && options.length === 0 ? (
              <div aria-busy="true" className="grid gap-4 px-2.5 py-2.5">
                <Skeleton className="h-4.5 w-2/3" />
                <Skeleton className="h-4.5 w-1/2" />
                <Skeleton className="h-4.5 w-3/5" />
              </div>
            ) : hasFailed ? (
              <OptionsError onRetry={picker.retry} />
            ) : (
              <>
                <CommandEmpty>
                  {emptyLabel ?? t("results_not_found")}
                </CommandEmpty>
                <CommandGroup>
                  {options.map(option => (
                    <CommandItem
                      data-checked={selected.has(option.id)}
                      key={option.id}
                      onSelect={() => {
                        onSelect(option);
                        if (closeOnSelect) setOpen(false);
                      }}
                      value={String(option.id)}
                    >
                      {renderOption(option)}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
