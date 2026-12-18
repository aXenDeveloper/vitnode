import type { LucideIconData } from "lucide-react";

import React from "react";

export type LucideIconSnapshot = Record<string, LucideIconData | null>;

export interface LucideIconCollector {
  collect: (name: string, icon: LucideIconData | null) => void;
  snapshot: () => LucideIconSnapshot;
}

let prepared: ((name: string) => LucideIconData | undefined) | undefined;

const icons = new Map<string, LucideIconData | null>();
const requests = new Map<string, Promise<LucideIconData | undefined>>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

export const readLucideIcon = (
  name: string,
): LucideIconData | null | undefined => {
  const icon = icons.get(name);

  if (icon !== undefined) return icon;

  return prepared ? (prepared(name) ?? null) : undefined;
};

export const subscribeLucideIcons = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const seedLucideIcons = (seeded: LucideIconSnapshot): void => {
  for (const [name, icon] of Object.entries(seeded)) icons.set(name, icon);

  notify();
};

// oxlint-disable-next-line typescript/promise-function-async
export const loadLucideIcon = (name: string) => {
  const cached = requests.get(name);

  if (cached) return cached;

  const known = readLucideIcon(name);
  const request =
    known === undefined
      ? import("./icon-source").then(async source => {
          const icon = await source.load(name);

          icons.set(name, icon ?? null);
          notify();

          return icon;
        })
      : Promise.resolve(known ?? undefined);

  requests.set(name, request);

  return request;
};

let everyIcon: Promise<void> | undefined;

// oxlint-disable-next-line typescript/promise-function-async
export const preloadAllLucideIcons = (): Promise<void> => {
  everyIcon ??= import("./icon-source").then(async source => {
    prepared = await source.prepare();
    notify();
  });

  return everyIcon;
};

export const createLucideIconCollector = (): LucideIconCollector => {
  const collected = new Map<string, LucideIconData | null>();

  return {
    collect: (name, icon) => {
      collected.set(name, icon);
    },
    snapshot: () => Object.fromEntries(collected),
  };
};

export const LucideIconCollectorContext = React.createContext<
  LucideIconCollector | undefined
>(undefined);
