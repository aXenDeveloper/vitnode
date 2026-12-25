import { cn } from "cn";

/** One row of a popup at the caret. Pressing it never takes the focus from the editor. */
export const SuggestionOption = ({
  children,
  id,
  isActive,
  onHover,
  onSelect,
}: {
  children: React.ReactNode;
  id: string;
  isActive: boolean;
  onHover: () => void;
  onSelect: () => void;
}) => (
  <button
    aria-selected={isActive}
    className={cn(
      "flex min-h-9 w-full shrink-0 items-center gap-2 rounded-sm px-2 py-1.5 text-start text-sm pointer-coarse:min-h-11",
      isActive && "bg-accent text-accent-foreground",
    )}
    data-active={isActive}
    id={id}
    onClick={onSelect}
    onMouseDown={event => {
      event.preventDefault();
    }}
    onMouseEnter={onHover}
    role="option"
    tabIndex={-1}
    type="button"
  >
    {children}
  </button>
);
