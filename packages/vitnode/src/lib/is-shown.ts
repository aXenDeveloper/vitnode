/** Whether the element takes up space on the page, so it can hold the focus. */
export const isShown = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement &&
  element !== document.body &&
  element.getClientRects().length > 0;
