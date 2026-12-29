import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useDebouncedCallback } from "use-debounce";
import { useTranslations } from "use-intl";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "../ui/input-group";
import { Spinner } from "../ui/spinner";
import { useDataTableUrl } from "./navigation";
import { readTableSearch, withTableSearch } from "./url-state";

export function SearchDataTable({
  searchPlaceholder,
}: {
  searchPlaceholder?: string;
}) {
  const t = useTranslations("core.global");
  const { isPending, navigate, searchParams } = useDataTableUrl();
  const searchValue = readTableSearch(searchParams);
  const [value, setValue] = React.useState(searchValue);
  const [prevSearchValue, setPrevSearchValue] = React.useState(searchValue);
  // What the box itself last asked the URL for. The URL drops short terms, so
  // syncing back from it would erase what is still being typed.
  const [requested, setRequested] = React.useState<null | string>(null);

  if (searchValue !== prevSearchValue) {
    setPrevSearchValue(searchValue);
    setRequested(null);
    if (searchValue !== requested) setValue(searchValue);
  }

  const handleChangeSearch = useDebouncedCallback((value: string) => {
    const next = withTableSearch(searchParams, value);
    const nextValue = readTableSearch(next);
    if (nextValue !== searchValue) setRequested(nextValue);
    navigate(next);
  }, 500);

  return (
    <InputGroup>
      <InputGroupInput
        aria-busy={isPending}
        aria-label={searchPlaceholder ?? t("search_placeholder")}
        autoComplete="off"
        enterKeyHint="search"
        onChange={e => {
          setValue(e.target.value);
          handleChangeSearch(e.target.value);
        }}
        onKeyDown={event => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          handleChangeSearch.flush();
        }}
        placeholder={searchPlaceholder ?? t("search_placeholder")}
        spellCheck={false}
        type="search"
        value={value}
      />
      <InputGroupAddon>
        {isPending ? (
          <Spinner />
        ) : (
          <MagnifyingGlassIcon aria-hidden weight="duotone" />
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
