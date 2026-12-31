import React from "react";

import type { PhosphorIconData } from "./phosphor";

export type PhosphorIconSnapshot = Record<string, null | PhosphorIconData>;

export interface PhosphorIconCollector {
  collect: (name: string, icon: null | PhosphorIconData) => void;
  snapshot: () => PhosphorIconSnapshot;
}

let prepared: ((name: string) => PhosphorIconData | undefined) | undefined;

const icons = new Map<string, null | PhosphorIconData>();
const requests = new Map<string, Promise<PhosphorIconData | undefined>>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

// Icons in the visible picker rows often resolve together from one group.
let updatePending = false;
const notifyLoaded = () => {
  if (updatePending) return;
  updatePending = true;
  queueMicrotask(() => {
    updatePending = false;
    notify();
  });
};

export const readPhosphorIcon = (
  name: string,
): null | PhosphorIconData | undefined => {
  const icon = icons.get(name);

  if (icon !== undefined) return icon;

  return prepared ? (prepared(name) ?? null) : undefined;
};

export const subscribePhosphorIcons = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const seedPhosphorIcons = (seeded: PhosphorIconSnapshot): void => {
  for (const [name, icon] of Object.entries(seeded)) icons.set(name, icon);

  notify();
};

// oxlint-disable-next-line typescript/promise-function-async
export const loadPhosphorIcon = (name: string) => {
  const cached = requests.get(name);

  if (cached) return cached;

  const known = readPhosphorIcon(name);
  const request =
    known === undefined
      ? import("./icon-source")
          .then(async source => {
            const icon = await source.load(name);

            icons.set(name, icon ?? null);
            notifyLoaded();

            return icon;
          })
          .catch((error: unknown) => {
            requests.delete(name);
            throw error;
          })
      : Promise.resolve(known ?? undefined);

  requests.set(name, request);

  return request;
};

let everyIcon: Promise<void> | undefined;

// oxlint-disable-next-line typescript/promise-function-async
export const preloadAllPhosphorIcons = (): Promise<void> => {
  everyIcon ??= import("./icon-source").then(async source => {
    prepared = await source.prepare();
    notify();
  });

  return everyIcon;
};

export const createPhosphorIconCollector = (): PhosphorIconCollector => {
  const collected = new Map<string, null | PhosphorIconData>();

  return {
    collect: (name, icon) => {
      collected.set(name, icon);
    },
    snapshot: () => Object.fromEntries(collected),
  };
};

export const PhosphorIconCollectorContext = React.createContext<
  PhosphorIconCollector | undefined
>(undefined);
