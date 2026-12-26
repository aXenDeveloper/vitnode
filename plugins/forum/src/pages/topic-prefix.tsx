/** A short label on the same line as the title, never part of its link or slug. */
export const TopicPrefix = ({ value }: { value?: string | null }) =>
  value ? (
    <bdi className="bg-primary/10 text-foreground me-2 inline-block max-w-full rounded-md px-2 py-0.5 align-middle text-sm leading-5 font-semibold tracking-normal wrap-anywhere">
      {value}
    </bdi>
  ) : null;

/** One forum's filter. A link to a retired label remains clearable. */
export const PrefixSelect = ({
  label,
  none,
  onChange,
  options,
  value,
}: {
  label: string;
  none: string;
  onChange: (value: string) => void;
  options: string[];
  value: string;
}) => (
  <select
    aria-label={label}
    className="bg-background text-foreground border-input focus-visible:ring-ring mb-1 min-h-11 max-w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-2 sm:min-h-9 sm:w-fit sm:text-sm"
    value={value}
    onChange={event => onChange(event.target.value)}
  >
    <option value="">{none}</option>
    {value && !options.includes(value) ? (
      <option value={value}>{value}</option>
    ) : null}
    {options.map(prefix => (
      <option key={prefix} value={prefix}>
        {prefix}
      </option>
    ))}
  </select>
);
