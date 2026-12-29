import { AUTO_FORM_TIP_SLOT } from "./tip";

const FOCUSABLE_SELECTOR =
  "input, textarea, select, button, [contenteditable=true], [tabindex]:not([tabindex='-1'])";

const UNAVAILABLE_SELECTOR =
  ".hidden, [hidden], [inert], [aria-hidden=true], [aria-disabled=true], :disabled, input[type=hidden]";

// A language switcher, tip or formatting toolbar may precede the editor.
// Prefer the control that reports the error, then the editable surface.
export const focusTargetOf = (field: HTMLElement): HTMLElement | null => {
  const candidates = [
    ...field.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ].filter(
    element =>
      element.dataset.slot !== AUTO_FORM_TIP_SLOT &&
      !element.closest(UNAVAILABLE_SELECTOR),
  );

  return (
    candidates.find(
      element => element.getAttribute("aria-invalid") === "true",
    ) ??
    candidates.find(element =>
      element.matches("input, textarea, select, [contenteditable=true]"),
    ) ??
    candidates[0] ??
    null
  );
};
