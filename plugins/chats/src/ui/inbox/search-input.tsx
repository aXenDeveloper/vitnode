import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react/ssr";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import React from "react";
import { useTranslations } from "use-intl";

/** A search field with a button that clears it. */
export const SearchInput = ({
  autoFocus = false,
  label,
  onChange,
  onKeyDown,
  placeholder,
  value,
}: {
  autoFocus?: boolean;
  label: string;
  onChange: (value: string) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder: string;
  value: string;
}) => {
  const t = useTranslations("@vitnode/chats.inbox");
  const input = React.useRef<HTMLInputElement>(null);

  return (
    <InputGroup className="pointer-coarse:h-11">
      <InputGroupAddon>
        <MagnifyingGlassIcon aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={label}
        autoComplete="off"
        // Only a view the member just asked for takes the focus.
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus={autoFocus}
        className="[&::-webkit-search-cancel-button]:hidden"
        enterKeyHint="search"
        onChange={event => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        ref={input}
        type="search"
        value={value}
      />
      {value ? (
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            aria-label={t("clear_search")}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
            size="icon-xs"
          >
            <XIcon aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
};
