import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";

/** A borderless menu at the end of a line, showing the current value. */
export const PollPick = <T extends string>({
  invalid,
  items,
  label,
  onChange,
  value,
}: {
  invalid?: boolean;
  items: { label: string; value: T }[];
  label: string;
  onChange: (next: T) => void;
  value: T;
}) => (
  <Select
    items={items}
    onValueChange={next => {
      const picked = items.find(item => item.value === next);
      if (picked) onChange(picked.value);
    }}
    value={value}
  >
    <SelectTrigger
      aria-invalid={invalid}
      aria-label={label}
      className="text-muted-foreground hover:text-foreground -me-1.5 max-w-none shrink-0 border-0 bg-transparent ps-2 pe-1.5 shadow-none data-[size=default]:h-9 dark:bg-transparent pointer-coarse:data-[size=default]:h-11"
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent align="end" className="w-auto min-w-(--anchor-width)">
      {items.map(item => (
        <SelectItem key={item.value} value={item.value}>
          {item.label}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);
