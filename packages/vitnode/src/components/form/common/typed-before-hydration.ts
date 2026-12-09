import React from "react";

import type { AnyFormFieldApi } from "../../ui/form";

/**
 * Text typed (or autofilled) into a server-rendered input before hydration
 * stays in the DOM, but the form state starts empty, so the next render wipes
 * it or the submit fails validation. On mount, adopt that text into the field.
 * Spread the returned ref onto the input.
 */
export const useTypedBeforeHydration = (field: AnyFormFieldApi) => {
  const ref = React.useRef<HTMLInputElement>(null);
  const adopt = React.useEffectEvent(() => {
    const typed = ref.current?.value;
    if (typed && typed !== (field.value ?? "")) field.onChange(typed);
  });

  React.useLayoutEffect(() => {
    adopt();
  }, []);

  return ref;
};
