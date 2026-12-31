import type { RegisteredBlock } from "../../blocks/types";
import type { EditorZoneState } from "../state/types";

import { getDefaultBlockRegistry } from "../../blocks/registry";

export const findRegisteredBlock = (
  zones: Readonly<Record<string, EditorZoneState>>,
  type: string,
): RegisteredBlock | undefined => {
  for (const zone of Object.values(zones)) {
    const found = zone.registry?.get(type);
    if (found) return found;
  }

  return getDefaultBlockRegistry()?.get(type);
};
