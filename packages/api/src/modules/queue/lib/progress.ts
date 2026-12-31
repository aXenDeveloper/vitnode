/** Scope progress to a worker reservation. A late write must never follow a retry. */
export const queueProgressKey = (id: number, reservedAt: Date) =>
  `queue:progress:${String(id)}:${String(reservedAt.getTime())}`;

export const normalizeProgress = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.floor(value)))
    : null;
