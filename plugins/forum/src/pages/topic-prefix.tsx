import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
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
    <bdi className="bg-primary/10 text-foreground me-2 inline-block max-w-full rounded-md px-2 py-0.5 align-middle text-sm leading-5 font-semibold tracking-normal wrap-anywhere">
      {value}
    </bdi>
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
      <select
        {...shared}
        aria-label={label}
        className="bg-background text-foreground border-input focus-visible:ring-ring min-h-11 max-w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-2 sm:min-h-9 sm:w-fit sm:text-sm"
        value={value}
        onChange={event => onChange(event.target.value)}
      >
        <option value="">{none}</option>
        {choices.map(prefix => (
          <option key={prefix} value={prefix}>
            {prefix}
          </option>
        ))}
      </select>
    );
  return (
    <>
      <button
        {...shared}
        type="button"
        ref={finalFocus}
        aria-controls={open ? drawerId : undefined}
        aria-expanded={!!open}
        aria-haspopup="dialog"
        className="bg-background text-foreground border-input focus-visible:ring-ring active:bg-muted flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg border px-3 text-base outline-none focus-visible:ring-2"
        onClick={() => setOpen(true)}
        onFocus={prepare}
        onPointerDown={prepare}
      >
        <span className="sr-only">{label}</span>
        <span className="min-w-0 flex-1 truncate text-start">
          {value || none}
        </span>
        <CaretDownIcon aria-hidden className="size-4" />
      </button>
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
