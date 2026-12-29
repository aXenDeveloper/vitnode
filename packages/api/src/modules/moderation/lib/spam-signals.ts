interface Submission {
  createdAt: Date;
  values: Record<string, unknown>;
}

/** Analyze a bounded sample. Never return the text or destinations. */
export const spamSignals = (sample: Submission[]) => {
  const times = sample
    .map(row => row.createdAt.getTime())
    .sort((a, b) => a - b);
  const burst = times.some(
    (time, i) =>
      i >= 2 && time - (times[i - 2] ?? Number.NEGATIVE_INFINITY) <= 600000,
  );
  const texts = new Set<string>();
  const destinations = new Set<string>();
  let duplicate = false;
  let links = false;
  for (const row of sample) {
    const parts: string[] = [];
    let left = 300;
    const collect = (value: unknown, depth: number) => {
      if (--left < 0 || depth > 12) return;
      if (typeof value === "string") {
        parts.push(value.slice(0, 2048));
      } else if (value && typeof value === "object") {
        for (const [field, child] of Object.entries(value)) {
          if (left <= 0) break;
          if (!["type", "id", "language", "locale"].includes(field))
            collect(child, depth + 1);
        }
      }
    };
    collect(row.values, 0);
    const text = parts
      .join(" ")
      .slice(0, 8192)
      .toLowerCase()
      .replace(/\s+/gu, " ")
      .trim();
    if (text.length >= 30 && texts.has(text)) duplicate = true;
    texts.add(text);
    const sites = new Set<string>();
    for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gu)) {
      try {
        sites.add(new URL(match[0]).hostname);
      } catch {
        continue;
      }
    }
    for (const host of sites) {
      if (destinations.has(host)) links = true;
      destinations.add(host);
    }
  }

  return { burst, duplicate, links };
};
