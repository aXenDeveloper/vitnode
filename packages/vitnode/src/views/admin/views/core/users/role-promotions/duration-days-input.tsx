import { ROLE_GRANT_MAX_DAYS } from "@vitnode/api/lib/shared/role-automation";
import React from "react";

import { Input } from "@/components/ui/input";

/** How many days a role lasts. Keeps what is typed, so it can be cleared and retyped. */
export const DurationDaysInput = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (days: number) => void;
  value: number;
}) => {
  const [text, setText] = React.useState(() => String(value));

  return (
    <Input
      aria-label={label}
      className="w-18 text-center tabular-nums transition-[opacity,translate] duration-200 motion-reduce:transition-none starting:translate-x-1.5 starting:opacity-0"
      inputMode="numeric"
      max={ROLE_GRANT_MAX_DAYS}
      min={1}
      onBlur={() => {
        setText(String(value));
      }}
      onChange={event => {
        setText(event.target.value);
        const days = Number.parseInt(event.target.value, 10);
        if (days >= 1) onChange(Math.min(ROLE_GRANT_MAX_DAYS, days));
      }}
      type="number"
      value={text}
    />
  );
};
