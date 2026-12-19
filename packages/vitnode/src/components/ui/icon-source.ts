import { aliases, groups, groupSize, names } from "../../icon-data/_index";
import { legacyIconNames } from "../../lib/icon-aliases";

const indices = new Map(names.map((name, index) => [name, index]));
for (const mapping of [aliases, legacyIconNames]) {
  for (const [alias, name] of Object.entries(mapping)) {
    const index = indices.get(name);
    if (index !== undefined && !indices.has(alias)) indices.set(alias, index);
  }
}

/** All resolvable public names. The picker lists only the canonical set. */
export const iconNames = () => [...indices.keys()];
export const canonicalIconName = (name: string) => {
  const index = indices.get(name);
  return index === undefined ? undefined : names[index];
};

type IconGroup = ReturnType<(typeof groups)[number]>;
const pending = new Map<number, IconGroup>();

// oxlint-disable-next-line typescript/promise-function-async
const loadGroup = (group: number) => {
  const cached = pending.get(group);
  if (cached) return cached;
  const request = groups[group]().catch((error: unknown) => {
    pending.delete(group);
    throw error;
  });
  pending.set(group, request);
  return request;
};

/** Browser loads are shared by all names in the same group, including aliases. */
export const load = async (name: string) => {
  const index = indices.get(name);
  if (index === undefined) return undefined;
  const group = await loadGroup(Math.floor(index / groupSize));
  return group[`i${index}`];
};

/** Prepare a synchronous lookup once per server process, never per request. */
export const prepare = async () => {
  const loaded = await Promise.all(
    groups.map(async (_, group) => loadGroup(group)),
  );
  return (name: string) => {
    const index = indices.get(name);
    if (index === undefined) return undefined;
    return loaded[Math.floor(index / groupSize)][`i${index}`];
  };
};
