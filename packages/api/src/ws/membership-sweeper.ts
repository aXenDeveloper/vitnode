import type { WSContext } from "hono/ws";

// Each channel owns its timer, join budget and authorization policy.
export const createMembershipSweeper = <
  T extends { checkedAt: number; clientIds: ReadonlySet<string> },
>({
  bind,
  bySocket,
  intervalMs,
  joinsPerMinute,
  now,
  onError,
  reauthMs,
  recheck,
}: {
  bind: (fn: () => void) => () => void;
  bySocket: ReadonlyMap<WSContext, ReadonlyMap<string, T>>;
  intervalMs: number;
  joinsPerMinute: number;
  now: () => number;
  onError: (error: unknown) => void;
  reauthMs: number;
  recheck: (memberships: T[]) => Promise<void>;
}) => {
  const joins = new WeakMap<WSContext, number[]>();
  let sweeper: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    clearInterval(sweeper);
    sweeper = undefined;
  };
  const sweep = async (): Promise<void> => {
    const due: T[] = [];
    for (const rooms of bySocket.values()) {
      for (const membership of rooms.values()) {
        if (membership.checkedAt + reauthMs <= now()) due.push(membership);
      }
    }
    if (due.length) await recheck(due);
    if (!bySocket.size) stop();
  };
  return {
    allowJoin: (ws: WSContext) => {
      const time = now();
      const recent = (joins.get(ws) ?? []).filter(at => at > time - 60_000);
      const allowed = recent.length < joinsPerMinute;
      if (allowed) recent.push(time);
      joins.set(ws, recent);
      return allowed;
    },
    countOf: (ws: WSContext) => {
      let count = 0;
      for (const membership of bySocket.get(ws)?.values() ?? [])
        count += membership.clientIds.size;
      return count;
    },
    startSweeper: () => {
      if (sweeper) return;
      sweeper = setInterval(
        bind(() => {
          sweep().catch(onError);
        }),
        intervalMs,
      );
      sweeper.unref?.();
    },
    stop,
    sweep,
  };
};
