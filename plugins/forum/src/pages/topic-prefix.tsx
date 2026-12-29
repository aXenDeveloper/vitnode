import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { useId, useRef, useState, useSyncExternalStore } from "react";

const { Drawer: PrefixDrawer, prepare } = lazyDrawer(
  async () => (await import("./topic-prefix-drawer")).TopicPrefixDrawer,
);

const phoneQuery = "(max-width: 39.999rem)";
const subscribe = (changed: () => void) => {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
const isPhone = () => window.matchMedia(phoneQuery).matches;
const desktop = () => false;

/** A short label on the same line as the title, never part of its link or slug. */
export const TopicPrefix = ({ value }: { value?: string | null }) =>
  value ? (
    <Badge
      className="me-2 h-auto min-h-5 align-middle tracking-normal"
      dot={false}
      variant="info"
    >
      <bdi className="wrap-anywhere whitespace-normal">{value}</bdi>
    </Badge>
  ) : null;

/** Show a labelled native control on desktop and a bottom drawer on phones. */
export const PrefixSelect = ({
  label,
  none,
  onChange,
  options,
  value,
  id,
  onBlur,
  errorId,
}: {
  id?: string;
  onBlur?: () => void;
  errorId?: string;
  label: string;
  none: string;
  onChange: (value: string) => void;
  options: readonly string[];
  value: string;
}) => {
  const phone = useSyncExternalStore(subscribe, isPhone, desktop);
  const [open, setOpen] = useState<boolean | null>(null);
  const drawerId = useId();
  const finalFocus = useRef<HTMLButtonElement>(null);
  const choices =
    value && !options.includes(value) ? [value, ...options] : options;
  const shared = {
    id,
    onBlur,
    "aria-invalid": !!errorId,
    "aria-describedby": errorId,
  };
  if (!phone)
    return (
      <NativeSelect
        {...shared}
        aria-label={label}
        value={value}
        onChange={event => onChange(event.target.value)}
      >
        <NativeSelectOption value="">{none}</NativeSelectOption>
        {choices.map(prefix => (
          <NativeSelectOption key={prefix} value={prefix}>
            {prefix}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  return (
    <>
      <Button
        {...shared}
        type="button"
        ref={finalFocus}
        aria-controls={open ? drawerId : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        className="min-h-11 w-full min-w-0 text-base"
        variant="outline"
        onClick={() => setOpen(true)}
        onFocus={prepare}
        onPointerDown={prepare}
      >
        <span className="sr-only">{label}</span>
        <span className="min-w-0 flex-1 truncate text-start">
          {value || none}
        </span>
        <CaretDownIcon aria-hidden className="size-4" />
      </Button>
      {open !== null && (
        <PrefixDrawer
          finalFocus={finalFocus}
          id={drawerId}
          label={label}
          none={none}
          onChange={onChange}
          open={open}
          onOpenChange={setOpen}
          options={choices}
          value={value}
        />
      )}
    </>
  );
};
