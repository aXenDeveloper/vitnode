import { CheckIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import React from "react";
import { useNow, useTranslations } from "use-intl";

import { inMinutes, MUTE_MINUTES, toLocalInput } from "./local-time";

/**
 * How long something stays quiet: the usual lengths, or a time of one's own.
 * `onForever` adds "Until I turn it back on".
 */
export const UntilPicker = ({
  disabled,
  onForever,
  onUntil,
}: {
  disabled?: boolean;
  onForever?: () => void;
  onUntil: (iso: string) => void;
}) => {
  const t = useTranslations("@vitnode/chats.settings.until");
  const id = React.useId();
  const now = useNow();
  const [custom, setCustom] = React.useState("");
  const [isPast, setIsPast] = React.useState(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {MUTE_MINUTES.map(minutes => (
          <Button
            disabled={disabled}
            key={minutes}
            onClick={() => {
              onUntil(inMinutes(minutes));
            }}
            size="sm"
            variant="outline"
          >
            {t(`minutes_${minutes}`)}
          </Button>
        ))}
        {onForever ? (
          <Button
            className="col-span-2"
            disabled={disabled}
            onClick={onForever}
            size="sm"
            variant="outline"
          >
            {t("forever")}
          </Button>
        ) : null}
      </div>
      <form
        className="flex flex-col gap-1.5"
        onSubmit={event => {
          event.preventDefault();
          event.stopPropagation();
          const date = new Date(custom);
          if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
            setIsPast(true);

            return;
          }
          onUntil(date.toISOString());
        }}
      >
        <label className="text-sm font-medium" htmlFor={id}>
          {t("custom")}
        </label>
        <div className="flex flex-col gap-2">
          <Input
            aria-describedby={isPast ? `${id}-error` : undefined}
            aria-invalid={isPast}
            className="w-full min-w-0"
            disabled={disabled}
            id={id}
            min={toLocalInput(now)}
            onChange={event => {
              setCustom(event.target.value);
              setIsPast(false);
            }}
            type="datetime-local"
            value={custom}
          />
          <Button
            disabled={disabled === true || custom === ""}
            type="submit"
            variant="secondary"
          >
            <CheckIcon aria-hidden="true" />
            {t("custom_set")}
          </Button>
        </div>
        {isPast ? (
          <p
            className="text-destructive text-sm leading-relaxed"
            id={`${id}-error`}
            role="alert"
          >
            {t("custom_past")}
          </p>
        ) : null}
      </form>
    </div>
  );
};
