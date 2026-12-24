/** Slides a menu row's highlight in from where the previous one was drawn. */
export const glideHighlightFrom = (next: Element, from: DOMRect) => {
  const to = next.getBoundingClientRect();
  if (!to.height) return;

  next.animate(
    [
      {
        transform: `translateY(${from.top - to.top}px) scaleY(${from.height / to.height})`,
      },
      { transform: "none" },
    ],
    { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
};
