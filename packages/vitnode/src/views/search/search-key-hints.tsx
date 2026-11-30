import { Kbd, KbdGroup } from "@/components/ui/kbd";

/** Keyboard legend under a search palette's results; hidden on small screens. */
export const SearchKeyHints = ({
  labels,
}: {
  labels: {
    close: string;
    keyDown: string;
    keyEnter: string;
    keyUp: string;
    navigate: string;
    open: string;
  };
}) => (
  <footer className="text-muted-foreground [&_[data-slot=kbd]]:bg-popover flex items-center gap-4 px-5 pt-2 pb-1.5 text-xs max-sm:hidden">
    <span className="flex items-center gap-1.5">
      <KbdGroup>
        <Kbd aria-label={labels.keyUp}>↑</Kbd>
        <Kbd aria-label={labels.keyDown}>↓</Kbd>
      </KbdGroup>
      {labels.navigate}
    </span>
    <span className="flex items-center gap-1.5">
      <Kbd aria-label={labels.keyEnter}>↵</Kbd>
      {labels.open}
    </span>
    <span className="ms-auto flex items-center gap-1.5">
      <Kbd>Esc</Kbd>
      {labels.close}
    </span>
  </footer>
);
