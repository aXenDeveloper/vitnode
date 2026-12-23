/**
 * Marks each element with `data-offscreen` while it is out of view;
 * `marketing.css` pauses every loop inside. Returns the cleanup for an effect.
 */
export const pauseOffscreen = (elements: Iterable<Element>) => {
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      target.toggleAttribute('data-offscreen', !isIntersecting)
    }
  })

  for (const element of elements) observer.observe(element)

  return () => {
    observer.disconnect()
  }
}
