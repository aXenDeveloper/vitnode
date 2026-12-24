import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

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

/** Anything this picker can offer: an identity and whatever renders it. */
export interface AsyncPickerOption {
  id: number;
}

export function AsyncPicker<TOption extends AsyncPickerOption>({
  className,
  closeOnSelect = true,
  disabled,
  emptyLabel,
  invalid,
  onSelect,
  renderOption,
  search,
  searchPlaceholder,
  selectedIds = [],
  trigger,
}: {
  className?: string;
  /** Set to `false` to keep the list open while several options are picked. */
  closeOnSelect?: boolean;
  disabled?: boolean;
  emptyLabel?: string;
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
  const [options, setOptions] = React.useState<TOption[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);

  const runSearch = React.useCallback(
    async (value: string) => {
      setIsSearching(true);
      try {
        setOptions(await search(value));
      } catch (error) {
        // A search that fails is an empty list plus a console line, never a
        // thrown error: this sits inside a form, and taking the page down
        // because a lookup timed out loses whatever else was typed.
        // oxlint-disable-next-line no-console
        console.error(error);
        setOptions([]);
      } finally {
        setIsSearching(false);
      }
    },
    [search],
  );
  const debouncedSearch = useDebouncedCallback(runSearch, 400);
  const selected = new Set(selectedIds);

  return (
    <Popover
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setOptions([]);
          void runSearch("");
        }
      }}
      open={open}
    >
      <PickerTrigger
        aria-invalid={invalid}
        className={className}
        disabled={disabled}
      >
        {trigger}
      </PickerTrigger>

      <PopoverContent
        align="start"
        className="w-(--anchor-width) min-w-56 rounded-lg p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            onValueChange={debouncedSearch}
            placeholder={searchPlaceholder ?? t("search_placeholder")}
          />
          <CommandList>
            {isSearching && options.length === 0 ? (
              <div aria-busy="true" className="grid gap-4 px-2.5 py-2.5">
                <Skeleton className="h-4.5 w-2/3" />
                <Skeleton className="h-4.5 w-1/2" />
                <Skeleton className="h-4.5 w-3/5" />
              </div>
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
