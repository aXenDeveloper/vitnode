import { inFlightOwner } from "@vitnode/api/lib/settled-memo";
import { HTTPException } from "hono/http-exception";

interface Run {
  controller: AbortController;
  /** Whether a change of these messages makes the whole run useless. */
  isVoidedBy: (messageIds: ReadonlySet<number>) => boolean;
}

/**
 * AI work of this process that waits for the provider, by conversation.
 * Another process may run some too: it finds out when it checks the scope again
 * before storing, and throws its result away.
 */
const running = new Map<number, Set<Run>>();

/**
 * Runs `work` with a signal that aborts with `signal` or when
 * {@link cancelAiRuns} is called for the conversation.
 */
export const withAiRun = async <T>(
  {
    conversationId,
    isVoidedBy,
    signal,
  }: Pick<Run, "isVoidedBy"> & {
    conversationId: number;
    signal?: AbortSignal;
  },
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const run: Run = { controller: new AbortController(), isVoidedBy };
  const active = running.get(conversationId) ?? new Set<Run>();
  active.add(run);
  running.set(conversationId, active);
  try {
    return await work(
      signal
        ? AbortSignal.any([signal, run.controller.signal])
        : run.controller.signal,
    );
  } finally {
    active.delete(run);
    if (active.size === 0 && running.get(conversationId) === active) {
      running.delete(conversationId);
    }
  }
};

/**
 * Stops the provider calls this process has open for a conversation, after the
 * commit of what made them pointless. Without `messageIds` all of them: members
 * or consent changed. With them only runs those messages void, so an edit in a
 * busy chat leaves the others alone. Text already sent cannot be called back;
 * its result is thrown away.
 */
export const cancelAiRuns = (
  conversationId: number,
  messageIds?: readonly number[],
): void => {
  const changed = messageIds && new Set(messageIds);
  for (const run of running.get(conversationId) ?? []) {
    if (!changed || run.isVoidedBy(changed)) run.controller.abort();
  }
};

interface SharedWork {
  controller: AbortController;
  promise: Promise<unknown>;
  waiting: number;
}

const shared = new WeakMap<object, Map<string, SharedWork>>();

/**
 * Lets identical requests that overlap share one piece of work. It is aborted
 * only once every request waiting for it is gone. On Workers a request cannot
 * wait for another one's promise, so sharing stays inside one there.
 */
export const shareAiWork = async <T>(
  key: string,
  signal: AbortSignal,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const owner = inFlightOwner();
  const active = shared.get(owner) ?? new Map<string, SharedWork>();
  shared.set(owner, active);
  let entry = active.get(key);
  if (!entry || entry.controller.signal.aborted) {
    const controller = new AbortController();
    const created: SharedWork = {
      controller,
      promise: work(controller.signal).finally(() => {
        if (active.get(key) === created) active.delete(key);
      }),
      waiting: 0,
    };
    entry = created;
    active.set(key, created);
  }
  const joined = entry;
  joined.waiting += 1;
  const leave = () => {
    joined.waiting -= 1;
    if (joined.waiting === 0) joined.controller.abort();
  };
  if (signal.aborted) leave();
  else signal.addEventListener("abort", leave, { once: true });
  try {
    return (await joined.promise) as T;
  } catch (error) {
    // A response can be read once, and several requests may answer with this one.
    if (error instanceof HTTPException && error.res) {
      throw new HTTPException(error.status, { res: error.res.clone() });
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", leave);
  }
};
