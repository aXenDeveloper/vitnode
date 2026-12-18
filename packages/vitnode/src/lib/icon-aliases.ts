import {
  componentNameToIconName,
  iconNameToComponentName,
} from "@vitnode/api/lib/emoji-icon";

/** Resolve the picker’s normalized component names without shadowing real names. */
export const iconAliases = <T>(imports: Record<string, T>) => {
  const entries = Object.entries(imports);
  const resolved = new Map(entries);
  for (const [name, value] of entries) {
    if (!/\d|(?:^|-)[a-z](?:-|$)/.test(name)) continue;
    const alias = componentNameToIconName(iconNameToComponentName(name));
    if (!resolved.has(alias)) resolved.set(alias, value);
  }
  return resolved;
};
