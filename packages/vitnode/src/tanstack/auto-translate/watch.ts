import { AUTO_TRANSLATE_MAX_ITEMS } from "@vitnode/api/content/auto-translate";

import type { AutoTranslateItemRequest } from "./query";

import { lookupAutoTranslations } from "./query";
import { autoTranslateItemKey, type AutoTranslateStore } from "./store";

const MAX_WAIT_MS = 60_000;

/** One batched read at a time. Hints wake the timer without cancelling an
 * in-flight read. Unrelated renders and other posts never restart the deadline. */
export const watchTranslations = (
  store: AutoTranslateStore,
  targets: Map<string, AutoTranslateItemRequest>,
  locale: string,
  auto: boolean,
  lookup = lookupAutoTranslations,
) => {
  const waiting = new Map<
    AutoTranslateItemRequest,
    { deadline: number; next: number; delay: number }
  >();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading = false;

  const schedule = (hint = false) => {
    if (controller.signal.aborted) return;
    const now = Date.now();
    for (const [key, target] of targets) {
      if (
        !(auto || store.isManual(locale, key)) ||
        store.isShowingOriginal(key) ||
        !store.isPending(locale, target)
      ) {
        waiting.delete(target);
        continue;
      }
      const state = waiting.get(target) ?? {
        deadline: now + MAX_WAIT_MS,
        next: now + 700,
        delay: 700,
      };
      if (hint) state.next = Math.min(state.next, now + 50);
      waiting.set(target, state);
    }
    const active = new Set(targets.values());
    let next = Infinity;
    for (const [item, state] of waiting) {
      if (!active.has(item)) waiting.delete(item);
      else next = Math.min(next, state.next, state.deadline);
    }
    clearTimeout(timer);
    if (!reading && next !== Infinity)
      timer = setTimeout(() => void read(), Math.max(0, next - now));
  };

  const read = async () => {
    reading = true;
    const now = Date.now();
    const items: AutoTranslateItemRequest[] = [];
    for (const [item, state] of waiting) {
      if (state.deadline <= now) {
        waiting.delete(item);
        store.failPending(locale, item);
      } else if (state.next <= now && items.length < AUTO_TRANSLATE_MAX_ITEMS) {
        const key = autoTranslateItemKey(item.contentTypeId, item.id);
        const fields = item.fields.filter(
          field =>
            store.get(locale, key, field.name, field.fingerprint)?.state ===
            "pending",
        );
        if (fields.length) items.push({ ...item, fields });
        state.delay = Math.min(4000, state.delay * 1.5);
        state.next = now + state.delay;
      }
    }
    if (items.length) {
      const response = await lookup({
        items,
        locale,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      }).catch(() => null);
      if (response && !controller.signal.aborted) store.ingest(response, items);
    }
    reading = false;
    schedule();
  };

  // Mounting a thread registers many records in one React commit.
  let queued = false;
  const changed = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      schedule();
    });
  };
  const unsubscribe = store.subscribe(changed);
  schedule();
  return {
    schedule,
    changed,
    stop: () => {
      controller.abort();
      clearTimeout(timer);
      unsubscribe();
    },
  };
};
