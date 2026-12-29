import React from "react";
import { useDebouncedCallback } from "use-debounce";

interface AsyncOptionsState<TOption> {
  hasFailed: boolean;
  isSearching: boolean;
  options: TOption[];
}

const SEARCH_DELAY_MS = 400;

/**
 * The options of a picker that asks `load` while its popup is open. Only the
 * newest search answers, so a slow older one never replaces it. A failed one
 * sets `hasFailed` and is logged, never thrown.
 */
export const useAsyncOptions = <TOption>(
  load: ((search: string) => Promise<TOption[]>) | undefined,
) => {
  const [state, setState] = React.useState<AsyncOptionsState<TOption>>({
    hasFailed: false,
    isSearching: false,
    options: [],
  });
  const latest = React.useRef({ id: 0, search: "" });

  const run = async (search: string) => {
    if (!load) return;

    const id = latest.current.id + 1;
    latest.current = { id, search };
    setState(current => ({ ...current, isSearching: true }));
    try {
      const options = await load(search);
      if (latest.current.id !== id) return;
      setState({ hasFailed: false, isSearching: false, options });
    } catch (error) {
      // oxlint-disable-next-line no-console
      console.error(error);
      if (latest.current.id !== id) return;
      setState({ hasFailed: true, isSearching: false, options: [] });
    }
  };
  const search = useDebouncedCallback(run, SEARCH_DELAY_MS);

  const restart = (value: string) => {
    search.cancel();
    setState({ hasFailed: false, isSearching: false, options: [] });
    void run(value);
  };

  return {
    ...state,
    /** Lists the options afresh, for a popup that just opened. */
    open: () => {
      restart("");
    },
    /** Repeats the search that failed. */
    retry: () => {
      restart(latest.current.search);
    },
    /** Searches once typing pauses. */
    search,
  };
};
