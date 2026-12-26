/** Keep the requested beat for short labels. Even long translations start
 * their last letter within 300ms of the first. All times are in seconds. */
export const textStagger = (count: number, step: number) =>
  count < 2 ? 0 : Math.min(step, 0.3 / (count - 1));
