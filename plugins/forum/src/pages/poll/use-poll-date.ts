import { useFormatter } from "use-intl";

const YEAR_SHOWN = 300 * 86_400_000;

/**
 * Formats a `datetime-local` value as it was typed, in the member's own time
 * zone rather than the site's; `null` while it isn't a whole date.
 */
export const usePollDate = () => {
  const format = useFormatter();

  return (local: string): null | string => {
    const date = new Date(local);

    return Number.isNaN(date.getTime())
      ? null
      : format.dateTime(date, {
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          month: "short",
          // A date this far away could be read as an earlier one.
          year:
            date.getTime() - Date.now() > YEAR_SHOWN ? "numeric" : undefined,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
  };
};
