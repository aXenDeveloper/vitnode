import { CaretUpDownIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import { RoleFormat } from "@/components/role-format";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { useAsyncOptions } from "@/hooks/use-async-options";

import type { AdminRoleOption, AdminRoleSearch } from "./roles-query";

/** Picks the role that takes over the members of a deleted one. `labelId` is its visible label. */
export const MoveRolePicker = ({
  excludeId,
  labelId,
  onSelect,
  searchRoles,
  value,
}: {
  excludeId: number;
  labelId: string;
  onSelect: (role: AdminRoleOption) => void;
  searchRoles: AdminRoleSearch;
  value: AdminRoleOption | null;
}) => {
  const t = useTranslations("core.global");
  const tRole = useTranslations("admin.role.delete");
  const [open, setOpen] = React.useState(false);
  const { hasFailed, isSearching, options, ...picker } =
    useAsyncOptions(searchRoles);

  const visibleOptions = options.filter(option => option.id !== excludeId);

  return (
    <Popover
      onOpenChange={next => {
        setOpen(next);
        if (next) picker.open();
      }}
      open={open}
    >
      <PopoverTrigger
        aria-labelledby={`${labelId} ${labelId}-value`}
        id={`${labelId}-value`}
        render={
          <Button
            className="w-full justify-start font-normal"
            variant="outline"
          />
        }
      >
        {value ? (
          <RoleFormat className="truncate" role={value} />
        ) : (
          <span className="text-muted-foreground">{tRole("selectRole")}</span>
        )}
        <CaretUpDownIcon aria-hidden className="ms-auto opacity-50" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-56 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            onValueChange={picker.search}
            placeholder={t("search_placeholder")}
          />
          <CommandList>
            {isSearching && visibleOptions.length === 0 ? (
              <div className="flex items-center justify-center py-6">
                <Spinner />
              </div>
            ) : hasFailed ? (
              <OptionsError onRetry={picker.retry} />
            ) : (
              <>
                <CommandEmpty>{t("results_not_found")}</CommandEmpty>
                <CommandGroup>
                  {visibleOptions.map(role => (
                    <CommandItem
                      key={role.id}
                      onSelect={() => {
                        onSelect(role);
                        setOpen(false);
                      }}
                      value={String(role.id)}
                    >
                      <span
                        className={cn(
                          "size-4 shrink-0 rounded-full border",
                          value?.id === role.id
                            ? "bg-primary border-primary"
                            : "border-input",
                        )}
                      />
                      <RoleFormat className="truncate" role={role} />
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
};
