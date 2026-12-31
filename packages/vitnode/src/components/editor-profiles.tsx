import type { EditorProfiles } from "@vitnode/api/lib/site-settings";

import React from "react";

export type EditorScope = EditorProfiles[number]["scope"];
export const EditorProfilesContext = React.createContext<EditorProfiles>([]);

export const toolsForEditor = (
  profiles: EditorProfiles,
  scope: EditorScope,
  role: null | number,
) => {
  for (const kind of [scope, "default"]) {
    const matches = profiles.filter(row => row.scope === kind);
    const profile =
      matches.find(row => row.role === role) ??
      matches.find(row => row.role === null);
    if (profile) return profile.tools;
  }
  return undefined;
};
