import type { QueryClient } from "@tanstack/react-query";

import { intlQueryOptions } from "@vitnode/core/tanstack/i18n";

import { inboxQueryOptions } from "@/client/queries";

import { INBOX_NAMESPACES } from "./namespaces";

const importPanel = async () => await import("./inbox-panel");
type PanelModule = Awaited<ReturnType<typeof importPanel>>;

let loading: null | Promise<PanelModule> = null;

/**
 * The panel's code, for `React.use`. Once it has arrived the promise carries
 * React's `status` and `value`, so a prepared panel opens without suspending.
 */
// Not `async`: `React.use` needs the same promise on every call.
// oxlint-disable-next-line typescript/promise-function-async
export const loadPanel = (): Promise<PanelModule> => {
  if (loading) return loading;

  const promise = importPanel();
  loading = promise;
  void promise.then(
    module => {
      void Object.assign(promise, { status: "fulfilled", value: module });
    },
    () => {
      // A failed chunk load may succeed on the next try.
      loading = null;
    },
  );

  return promise;
};

/** Loads the panel's code, strings and first conversations before it is opened. */
export const preparePanel = async ({
  locale,
  queryClient,
  viewerId,
}: {
  locale: string;
  queryClient: QueryClient;
  viewerId: number;
}): Promise<void> => {
  await Promise.allSettled([
    loadPanel(),
    queryClient.query({
      ...intlQueryOptions({ locale, namespaces: INBOX_NAMESPACES }),
      staleTime: "static",
    }),
    queryClient.infiniteQuery(inboxQueryOptions({ filter: "all", viewerId })),
  ]);
};
