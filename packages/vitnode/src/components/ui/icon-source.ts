import type { LucideIconData } from "lucide-react";

import imports from "lucide-react/dynamicIconImports.mjs";

import { iconAliases } from "../../lib/icon-aliases";

// Browser and Node. Nitro supplies the same interface from prebuilt data on Workers.
type IconLoader = () => Promise<{ __iconData: LucideIconData }>;
const loaders = iconAliases(imports as Record<string, IconLoader>);

/** The original Lucide names, including aliases, in package order. */
export const iconNames = () => Object.keys(imports);

/** Load only the requested icon in the browser. */
export const load = async (name: string) =>
  (await loaders.get(name)?.())?.__iconData;

/** Return the synchronous lookup needed while rendering server HTML. */
export const prepare = async () => {
  const pending: ReturnType<IconLoader>[] = [];
  for (const loadIcon of loaders.values()) pending.push(loadIcon());
  const loaded = await Promise.all(pending);
  const icons = new Map<string, LucideIconData>();
  let index = 0;
  for (const name of loaders.keys())
    icons.set(name, loaded[index++].__iconData);
  return (name: string) => icons.get(name);
};
