import { cn } from "cn";
import { useSyncExternalStore } from "react";

interface KbdProps extends React.ComponentProps<"kbd"> {
  /** A key or ordered shortcut in one keycap. Takes precedence over children. */
  keys?: readonly string[] | string;
  /** Override browser detection. Server rendering defaults to "other". */
  platform?: "mac" | "other";
  /** Compact inline hint (default) or larger key for a shortcut list. */
  size?: "md" | "sm";
}

type KeyLabel = [
  label: string,
  spoken: string,
  macLabel?: string,
  macSpoken?: string,
];

const namedKeys = new Map<string, KeyLabel>([
  ["+", ["+", "Plus"]],
  [",", [",", "Comma"]],
  ["-", ["-", "Minus"]],
  [".", [".", "Period"]],
  ["/", ["/", "Slash"]],
  ["?", ["?", "Question mark"]],
  ["alt", ["Alt", "Alt", "⌥", "Option"]],
  ["backspace", ["Backspace", "Backspace", "⌫"]],
  ["cmd", ["⌘", "Command"]],
  ["ctrl", ["Ctrl", "Control", "⌃"]],
  ["delete", ["Delete", "Delete", "⌦"]],
  ["down", ["↓", "Down arrow"]],
  ["end", ["End", "End", "↘"]],
  ["enter", ["Enter", "Enter", "↵", "Return"]],
  ["esc", ["Esc", "Escape"]],
  ["home", ["Home", "Home", "↖"]],
  ["left", ["←", "Left arrow"]],
  ["mod", ["Ctrl", "Control", "⌘", "Command"]],
  ["pagedown", ["PgDn", "Page down", "⇟"]],
  ["pageup", ["PgUp", "Page up", "⇞"]],
  ["right", ["→", "Right arrow"]],
  ["shift", ["Shift", "Shift", "⇧"]],
  ["space", ["Space", "Space"]],
  ["tab", ["Tab", "Tab", "⇥"]],
  ["up", ["↑", "Up arrow"]],
]);

const keyLabel = (key: string, mac: boolean) => {
  const match = namedKeys.get(key.toLowerCase());
  if (!match) {
    const label = key.length === 1 ? key.toUpperCase() : key;
    return { label, spoken: label };
  }

  const [label, spoken, macLabel, macSpoken] = match;
  return {
    label: mac ? (macLabel ?? label) : label,
    spoken: mac ? (macSpoken ?? spoken) : spoken,
  };
};

const subscribe = () => () => {};
const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

const KeyLabels = ({
  keys,
  platform,
}: {
  keys: NonNullable<KbdProps["keys"]>;
  platform?: KbdProps["platform"];
}) => {
  const detectedMac = useSyncExternalStore(subscribe, isApple, () => false);
  const mac = platform ? platform === "mac" : detectedMac;
  const labels = (typeof keys === "string" ? [keys] : keys).map(key =>
    keyLabel(key, mac),
  );

  return (
    <>
      <span
        aria-hidden="true"
        className={cn("inline-flex items-center", mac ? "gap-px" : "gap-0.75")}
        dir="ltr"
      >
        {labels.map(({ label }, index) => (
          <span
            className={
              /^[⌘⌃⌥⇧↵⇥⌫⌦↑↓←→⇞⇟↖↘]$/.test(label) ? "text-[1.1em]" : undefined
            }
            // A shortcut can repeat a key.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
          >
            {label}
          </span>
        ))}
      </span>
      <span className="sr-only">
        {labels.map(({ spoken }) => spoken).join(" ")}
      </span>
    </>
  );
};

/**
 * Displays a shortcut without registering a keyboard handler. Pass children
 * for custom content or `keys` for platform labels and spoken key names.
 * @example <Kbd keys={["mod", "shift", "P"]} />
 */
const Kbd = ({
  children,
  className,
  keys,
  platform,
  size = "sm",
  ...props
}: KbdProps) => {
  if (keys === undefined ? children == null : !keys.length) return null;

  return (
    <kbd
      className={cn(
        "bg-card text-muted-foreground inset-ring-border pointer-events-none relative inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-sm align-middle font-mono font-medium whitespace-nowrap tabular-nums inset-ring select-none forced-colors:border forced-colors:border-current [&_svg:not([class*='size-'])]:size-3",
        size === "md"
          ? "h-5.5 min-w-5.5 px-1.5 text-xs/none"
          : "h-4.5 min-w-4.5 px-1.25 text-[0.6875rem]/none",
        className,
      )}
      data-size={size}
      data-slot="kbd"
      {...props}
    >
      {keys === undefined ? (
        children
      ) : (
        <KeyLabels keys={keys} platform={platform} />
      )}
    </kbd>
  );
};

/** Groups separate keycaps for one shortcut, e.g. `Ctrl` + `K`. */
const KbdGroup = ({ className, ...props }: React.ComponentProps<"kbd">) => (
  <kbd
    className={cn(
      "inline-flex shrink-0 items-center gap-0.5 align-middle whitespace-nowrap",
      className,
    )}
    data-slot="kbd-group"
    {...props}
  />
);

export { Kbd, KbdGroup };
