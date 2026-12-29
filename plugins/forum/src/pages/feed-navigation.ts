/** Only the last tab choice can navigate, even if the previous one is waiting for the range to open. */
export const createFeedNavigation = () => {
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = undefined;
    timer = undefined;
  };

  const schedule = (navigate: () => void, wait: number) => {
    cancel();
    frame = requestAnimationFrame(() => {
      frame = undefined;
      timer = setTimeout(navigate, wait);
    });
  };

  return { cancel, schedule };
};
