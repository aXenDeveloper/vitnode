const EMPTY_IDS: ReadonlySet<number> = new Set();
export const EMPTY_MOTION = {
  entering: EMPTY_IDS,
  isShifting: false,
  removed: EMPTY_IDS,
};

/** Older pages append at the bottom. Only live changes move existing rows. */
export const notificationRowMotion = (
  previous: readonly number[],
  next: readonly number[],
): typeof EMPTY_MOTION => {
  if (previous.every((id, index) => next[index] === id)) return EMPTY_MOTION;

  const before = new Set(previous);
  const after = new Set(next);
  return {
    entering: new Set(next.filter(id => !before.has(id))),
    isShifting: true,
    removed: new Set(previous.filter(id => !after.has(id))),
  };
};
