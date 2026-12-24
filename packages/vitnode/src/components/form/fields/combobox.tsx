import { useQuery } from "@tanstack/react-query";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipList,
  ComboboxChipOverflow,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { FormControl } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { useValueSwapEnter, valueSwapKey } from "@/components/ui/value-swap";

import type { ItemAutoFormComponentProps } from "../auto-form";
import type { ComboboxItemGroup, ComboboxOption } from "./combobox-groups";

import { AutoFormFieldFrame } from "../common/field-frame";
import { groupComboboxItems } from "./combobox-groups";

/** One option of an async combobox; the field stores the whole object. */
export interface ComboboxAsyncItem {
  label: string;
  value: string;
}
type ComboboxFetchData = (params: {
  search: string;
}) => ComboboxAsyncItem[] | Promise<ComboboxAsyncItem[]>;

export const COMBOBOX_INERT_QUERY_KEY = "combobox:no-fetcher";

type AutoFormComboboxProps = ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Combobox>, "items" | "value"> & {
    className?: string;
    /** Display labels (and optional groups) for the schema's enum values. */
    labels?: ComboboxOption[];
    /** With `multiple`, how many selected chips show before the rest collapse. */
    maxVisibleChips?: number;
    placeholder?: string;
    /** Custom chip content. The remove button retains the option label. */
    renderChip?: (item: ComboboxAsyncItem) => React.ReactNode;
    /** Custom row content for enum values and async results. */
    renderItem?: (item: ComboboxAsyncItem) => React.ReactNode;
    showClear?: boolean;
  } & (
    | {
        /**
         * Loads the options for the typed search (debounced by 500 ms). The
         * field then stores {@link ComboboxAsyncItem} objects instead of enum
         * strings.
         */
        fetchData: ComboboxFetchData;
        id: string;
        /** The TanStack Query key prefix; the search is appended to it. */
        queryKey: readonly unknown[];
        searchPlaceholder?: string;
      }
    | {
        fetchData?: undefined;
        id?: string;
        queryKey?: undefined;
        searchPlaceholder?: string;
      }
  );

type ComboboxRootProps = React.ComponentProps<typeof Combobox>;
type ComboboxOnValueChange = NonNullable<ComboboxRootProps["onValueChange"]>;
type ComboboxOnInputValueChange = NonNullable<
  ComboboxRootProps["onInputValueChange"]
>;

const isSameAsyncItem: ComboboxRootProps["isItemEqualToValue"] = (
  itemValue,
  value,
) => {
  const item = itemValue as ComboboxAsyncItem | null | undefined;
  const currentValue = value as ComboboxAsyncItem | null | undefined;

  return item?.value === currentValue?.value;
};

const useComboboxAsyncItems = ({
  fetchData,
  id,
  queryKey,
}: {
  fetchData?: ComboboxFetchData;
  id?: string;
  queryKey?: readonly unknown[];
}) => {
  const [search, setSearch] = React.useState("");
  const { data, isError, isLoading, refetch } = useQuery({
    // `queryKey` is required wherever `fetchData` is - see the props type - so
    // the fallback below belongs to the synchronous case alone, whose query is
    // disabled and never holds an answer.
    queryKey: queryKey
      ? [...queryKey, { search }]
      : [COMBOBOX_INERT_QUERY_KEY, id ?? null],
    queryFn: async () => {
      if (!fetchData) return [];

      return await fetchData({ search });
    },
    enabled: typeof fetchData === "function",

    retry: false,
  });

  const handleChangeSearch = useDebouncedCallback((value: string) => {
    setSearch(value);
  }, 500);

  return {
    data,
    handleChangeSearch,
    isLoading,
    onRetry: isError && !data ? () => void refetch() : undefined,
  };
};

const useComboboxSource = ({
  fetchData,
  filter,
  id,
  enumItems,
  labels,
  onInputValueChange,
  placeholder,
  queryKey,
  searchPlaceholder,
}: {
  enumItems: string[];
  fetchData?: ComboboxFetchData;
  filter: ComboboxRootProps["filter"];
  id?: string;
  labels: ComboboxOption[];
  onInputValueChange?: ComboboxOnInputValueChange;
  placeholder?: string;
  queryKey?: readonly unknown[];
  searchPlaceholder?: string;
}) => {
  const t = useTranslations("core.global");
  const isAsync = typeof fetchData === "function";
  const { data, handleChangeSearch, isLoading, onRetry } =
    useComboboxAsyncItems({
      fetchData,
      id,
      queryKey,
    });
  const labelByValue = new Map(labels.map(item => [item.value, item.label]));
  const staticItemLabel = (item: string) => labelByValue.get(item) ?? item;
  const fallbackPlaceholder = placeholder ?? t("select_option");
  const onComboboxInputValueChange: ComboboxOnInputValueChange = (
    value,
    event,
  ) => {
    if (isAsync) {
      handleChangeSearch(value);
    }
    onInputValueChange?.(value, event);
  };

  if (isAsync) {
    return {
      filter: null,
      groupedItems: null,
      inputPlaceholder: searchPlaceholder ?? fallbackPlaceholder,
      isAsync,
      isItemEqualToValue: isSameAsyncItem,
      isLoading,
      items: data ?? [],
      itemToStringLabel: undefined,
      onInputValueChange: onComboboxInputValueChange,
      onRetry,
      staticItemLabel,
    };
  }

  return {
    filter,
    groupedItems: groupComboboxItems(enumItems, labels),
    inputPlaceholder: fallbackPlaceholder,
    isAsync,
    isItemEqualToValue: undefined,
    isLoading,
    items: enumItems,
    itemToStringLabel: staticItemLabel,
    onInputValueChange: onComboboxInputValueChange,
    onRetry: undefined,
    staticItemLabel,
  };
};

const ComboboxItemsList = ({
  groupedItems,
  isAsync,
  renderItem,
  staticItemLabel,
}: {
  groupedItems: ComboboxItemGroup[] | null;
  isAsync: boolean;
  renderItem?: (item: ComboboxAsyncItem) => React.ReactNode;
  staticItemLabel: (item: string) => string;
}) => {
  if (isAsync) {
    return (
      <ComboboxList>
        {(item: ComboboxAsyncItem) => (
          <ComboboxItem key={item.value} value={item}>
            {renderItem ? renderItem(item) : item.label}
          </ComboboxItem>
        )}
      </ComboboxList>
    );
  }

  const renderStaticItem = (item: string) => (
    <ComboboxItem key={item} value={item}>
      {renderItem
        ? renderItem({ label: staticItemLabel(item), value: item })
        : staticItemLabel(item)}
    </ComboboxItem>
  );

  if (groupedItems) {
    return (
      <ComboboxList>
        {(group: ComboboxItemGroup) => (
          <ComboboxGroup items={group.items} key={group.value}>
            {group.value && <ComboboxLabel>{group.value}</ComboboxLabel>}
            <ComboboxCollection>{renderStaticItem}</ComboboxCollection>
          </ComboboxGroup>
        )}
      </ComboboxList>
    );
  }

  return <ComboboxList>{renderStaticItem}</ComboboxList>;
};

const ComboboxPopupContent = ({
  isLoading,
  onRetry,
  ...listProps
}: React.ComponentProps<typeof ComboboxItemsList> & {
  isLoading: boolean;
  /** Set when the options could not be loaded. */
  onRetry?: () => void;
}) => {
  const t = useTranslations("core.global");

  if (listProps.isAsync && isLoading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2 p-2">
        <Skeleton className="h-6 rounded-sm" />
        <Skeleton className="h-6 rounded-sm" />
      </div>
    );
  }

  if (onRetry) return <OptionsError onRetry={onRetry} />;

  return (
    <>
      <ComboboxEmpty>{t("results_not_found")}</ComboboxEmpty>
      <ComboboxItemsList {...listProps} />
    </>
  );
};

const ComboboxChipValues = ({
  disabled,
  onBlur,
  staticItemLabel,
  maxVisibleChips,
  placeholder,
  renderChip,
  values,
}: {
  disabled?: boolean;
  maxVisibleChips?: number;
  onBlur: () => void;
  placeholder: string;
  renderChip?: (item: ComboboxAsyncItem) => React.ReactNode;
  staticItemLabel: (value: string) => string;
  values: (ComboboxAsyncItem | string)[];
}) => {
  const hiddenCount =
    maxVisibleChips === undefined ? 0 : values.length - maxVisibleChips;

  return (
    <>
      <ComboboxChipList>
        {values.slice(0, maxVisibleChips).map(value => {
          const item =
            typeof value === "string"
              ? {
                  label: staticItemLabel(value),
                  value,
                }
              : value;

          return (
            <ComboboxChip key={item.value} label={item.label}>
              {renderChip ? renderChip(item) : item.label}
            </ComboboxChip>
          );
        })}
        {hiddenCount > 0 && (
          <ComboboxChipOverflow count={hiddenCount} key="overflow" />
        )}
      </ComboboxChipList>
      <FormControl>
        <ComboboxChipsInput
          disabled={disabled}
          onBlur={onBlur}
          placeholder={values.length === 0 ? placeholder : undefined}
        />
      </FormControl>
    </>
  );
};

const isEmptyAsyncItem = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  typeof (value as Partial<ComboboxAsyncItem>).value !== "string";

const toComboboxValue = <Value,>(
  value: Value,
  multiple: boolean,
): never[] | null | Value => {
  if (multiple) return Array.isArray(value) ? value : [];
  if (value === undefined || isEmptyAsyncItem(value)) return null;

  return value;
};

/**
 * A searchable select for an `AutoForm` field, single or `multiple`.
 *
 * Without `fetchData` the options are the schema's enum values, filtered in
 * the browser. With `fetchData` they are loaded per search through TanStack
 * Query. Spread the props `AutoForm` passes and add a `label`.
 */
export const AutoFormCombobox = ({
  label,
  field,
  itemParams: _itemParams,
  multiLang: _multiLang,
  description,
  placeholder,
  otherProps,
  labels = [],
  labelRight,
  maxVisibleChips,
  tip,
  onValueChange,
  onInputValueChange,
  disabled,
  multiple = false,
  className,
  showClear,
  fetchData,
  id,
  queryKey,
  searchPlaceholder,
  filter,
  renderChip,
  renderItem,
  ...props
}: AutoFormComboboxProps) => {
  const anchor = useComboboxAnchor();
  const source = useComboboxSource({
    enumItems: otherProps?.enum ?? [],
    fetchData,
    filter,
    id,
    labels,
    onInputValueChange,
    placeholder,
    queryKey,
    searchPlaceholder,
  });
  const comboboxValue = toComboboxValue(field.value, multiple);
  const inputRef = React.useRef<HTMLInputElement>(null);
  useValueSwapEnter(inputRef, multiple ? "" : valueSwapKey(comboboxValue));
  const onComboboxValueChange: ComboboxOnValueChange = (value, event) => {
    field.onChange(value);
    onValueChange?.(value, event);
  };

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={otherProps.isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <Combobox
        autoHighlight
        defaultValue={comboboxValue}
        disabled={disabled}
        filter={source.filter}
        isItemEqualToValue={source.isItemEqualToValue}
        items={source.groupedItems ?? source.items}
        itemToStringLabel={source.itemToStringLabel}
        multiple={multiple}
        onInputValueChange={source.onInputValueChange}
        onValueChange={onComboboxValueChange}
        value={comboboxValue}
        {...props}
      >
        {multiple ? (
          <ComboboxChips className={className} ref={anchor}>
            <ComboboxValue>
              {(values: (ComboboxAsyncItem | string)[]) => (
                <ComboboxChipValues
                  disabled={disabled}
                  maxVisibleChips={maxVisibleChips}
                  onBlur={field.onBlur}
                  placeholder={source.inputPlaceholder}
                  renderChip={renderChip}
                  staticItemLabel={source.staticItemLabel}
                  values={values}
                />
              )}
            </ComboboxValue>
          </ComboboxChips>
        ) : (
          <FormControl>
            <ComboboxInput
              className={className}
              disabled={disabled}
              onBlur={field.onBlur}
              placeholder={source.inputPlaceholder}
              ref={inputRef}
              showClear={showClear}
            />
          </FormControl>
        )}
        <ComboboxContent anchor={multiple ? anchor : undefined}>
          <ComboboxPopupContent
            groupedItems={source.groupedItems}
            isAsync={source.isAsync}
            isLoading={source.isLoading}
            onRetry={source.onRetry}
            renderItem={renderItem}
            staticItemLabel={source.staticItemLabel}
          />
        </ComboboxContent>
      </Combobox>
    </AutoFormFieldFrame>
  );
};
