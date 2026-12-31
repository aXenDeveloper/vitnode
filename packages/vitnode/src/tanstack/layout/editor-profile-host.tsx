import type { ReactNode } from "react";

import { EditorProfilesContext } from "@/components/editor-profiles";

import { useSiteSettings } from "../site-settings/hooks";

export const EditorProfileHost = ({ children }: { children: ReactNode }) => {
  const settings = useSiteSettings();

  return (
    <EditorProfilesContext value={settings?.editorProfiles ?? []}>
      {children}
    </EditorProfilesContext>
  );
};
