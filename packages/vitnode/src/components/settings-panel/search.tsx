import {
  MagnifyingGlassIcon,
  MagnifyingGlassMinusIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";

import { fieldGroupClassName } from "@/components/ui/field-styles";

/** The live search text, so rows can mark what matched. */
export const SettingsSearchContext = React.createContext("");

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Marks literal matches in both themes. Keep the original font metrics and
 * offset the padding so partial matches don’t move the surrounding text.
 */
export const SettingsHighlight = ({ text }: { text: string }) => {
  const query = React.use(SettingsSearchContext).trim();
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, "gi"));

  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark
        className="-mx-px rounded-xs bg-yellow-300 box-decoration-clone px-px text-yellow-950 dark:bg-yellow-200 forced-colors:underline"
        // oxlint-disable-next-line react/no-array-index-key -- parts have no other identity
        key={index}
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
};

/** The search field at the top of a settings sidebar. */
export const SettingsSearchInput = ({
  label,
  onFocus,
  onValueChange,
  value,
}: {
  /** The placeholder and the accessible name. */
  label: string;
  onFocus?: () => void;
  onValueChange: (value: string) => void;
  value: string;
}) => (
  <label className={`${fieldGroupClassName} flex items-center gap-2 px-2.5`}>
    <MagnifyingGlassIcon
      aria-hidden
      className="text-muted-foreground size-4 shrink-0"
      weight="duotone"
    />
    <input
      aria-label={label}
      autoComplete="off"
      className="placeholder:text-muted-foreground h-8 w-full min-w-0 bg-transparent text-base outline-none pointer-coarse:h-11 pointer-fine:text-sm"
      onChange={event => {
        onValueChange(event.target.value);
      }}
      onFocus={onFocus}
      // Enter in the search must not submit a form around it.
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") event.preventDefault();
        if (event.key === "Escape" && value) {
          event.preventDefault();
          event.stopPropagation();
          onValueChange("");
        }
      }}
      placeholder={label}
      spellCheck={false}
      type="search"
      value={value}
    />
  </label>
);

/** Shown in the pane when no setting matches the search. */
export const SettingsNoResults = ({
  description,
  title,
}: {
  description: string;
  title: string;
}) => (
  <div
    className="flex h-full flex-col items-center justify-center gap-2 text-center wrap-anywhere"
    role="status"
  >
    <MagnifyingGlassMinusIcon
      aria-hidden
      className="text-muted-foreground size-6"
      weight="duotone"
    />
    <p className="font-medium">{title}</p>
    <p className="text-muted-foreground text-sm">{description}</p>
  </div>
);
