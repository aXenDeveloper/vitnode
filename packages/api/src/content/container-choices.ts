/** A shared, newline-separated list in the container metadata. The spelling
 * is part of each record, so retiring a choice never rewrites older records. */
export const containerChoices = (
  value: unknown,
  maxLength: number,
): string[] => {
  if (typeof value !== "string") return [];
  const labels = new Set<string>();
  for (const line of value.split(/\r?\n/)) {
    const label = line.trim();
    if (label && label.length <= maxLength && !/\p{Cc}/u.test(label)) {
      labels.add(label);
    }
  }
  return [...labels];
};
