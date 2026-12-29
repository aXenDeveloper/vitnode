import { useSelector } from "@tanstack/react-form";
import React from "react";

import { useFormApi } from "@/components/ui/form";

/** `true` while the draft form shows a version loaded into it, not yet saved. */
export const LegalLoadedVersionContext = React.createContext(false);

/** Whether the draft form around it holds text to save: edited, or loaded from a version. */
export const useHasUnsavedLegalDraft = (): boolean => {
  const { form } = useFormApi();
  const isEdited = useSelector(form.store, state => !state.isDefaultValue);

  return React.use(LegalLoadedVersionContext) || isEdited;
};
