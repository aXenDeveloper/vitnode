export const MAX_HEADER_QUERY = 100;

export const isSearchCompletion = (query: string, title: string) =>
  title.length > query.length &&
  title.length <= MAX_HEADER_QUERY &&
  title.toLowerCase().startsWith(query.toLowerCase());

/** Consume Tab or Right only for a visible suffix after a collapsed caret. */
export const acceptsSearchCompletion = ({
  altKey,
  ctrlKey,
  currentTarget,
  key,
  metaKey,
  shiftKey,
}: Pick<
  KeyboardEvent,
  "altKey" | "ctrlKey" | "key" | "metaKey" | "shiftKey"
> & {
  currentTarget: Pick<
    HTMLInputElement,
    "selectionEnd" | "selectionStart" | "value"
  >;
}): boolean =>
  !altKey &&
  !ctrlKey &&
  !metaKey &&
  !shiftKey &&
  (key === "Tab" || key === "ArrowRight") &&
  currentTarget.selectionStart === currentTarget.value.length &&
  currentTarget.selectionEnd === currentTarget.value.length;
