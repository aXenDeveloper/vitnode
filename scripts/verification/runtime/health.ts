import { setTimeout as sleep } from "node:timers/promises";

import type { ManagedProcess } from "./processes.ts";

import { VerificationError } from "../errors.ts";

const REQUEST_TIMEOUT_MS = 10_000;
const POLL_MS = 250;

export type HealthPath = "/api/health" | "/api/health/ready";

export interface HealthAnswer {
  httpStatus: number;
  /** `status` of the JSON body, `null` when the body is something else. */
  status: null | string;
}

type Observed = Pick<ManagedProcess, "exited" | "hasExited" | "tail">;

/** Asks one health probe. `null` means that nothing answered. */
export const readHealth = async (
  origin: string,
  path: HealthPath,
  signal: AbortSignal,
): Promise<HealthAnswer | null> => {
  let response: Response;
  try {
    response = await fetch(new URL(path, origin), {
      redirect: "manual",
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ]),
    });
  } catch {
    return null;
  }

  const body: unknown = await response.json().catch(() => null);
  const status =
    typeof body === "object" && body !== null && "status" in body
      ? body.status
      : null;

  return {
    httpStatus: response.status,
    status: typeof status === "string" ? status : null,
  };
};

const describe = (answer: HealthAnswer | null): string =>
  answer === null
    ? "no answer"
    : `HTTP ${answer.httpStatus} with status ${answer.status === null ? "missing" : `"${answer.status}"`}`;

const poll = async ({
  accepted,
  app,
  expected,
  origin,
  paths,
  signal,
}: {
  accepted: (answer: HealthAnswer) => boolean;
  app: Observed;
  expected: string;
  origin: string;
  paths: readonly HealthPath[];
  signal: AbortSignal;
}): Promise<void> => {
  const last = new Map<HealthPath, HealthAnswer | null>();

  for (;;) {
    if (app.hasExited()) {
      const { code, signal: killedBy } = await app.exited;
      throw new VerificationError(
        "app-exited",
        `The app stopped (${killedBy ?? `exit code ${String(code)}`}) before ${expected}.`,
        app.tail(30).split("\n"),
      );
    }
    if (signal.aborted) {
      // An interrupt or an outer deadline explains itself better than we can.
      if (
        signal.reason instanceof VerificationError &&
        signal.reason.reason !== "timeout"
      ) {
        throw signal.reason;
      }
      throw new VerificationError(
        "app-not-ready",
        `The deadline passed before ${expected}.`,
        [
          ...paths.map(path => `${path}: ${describe(last.get(path) ?? null)}`),
          ...app.tail(20).split("\n"),
        ],
      );
    }

    const answers = await Promise.all(
      paths.map(async path => {
        const answer = await readHealth(origin, path, signal);
        // The request the deadline cut short says nothing about the app.
        if (!signal.aborted) last.set(path, answer);

        return answer;
      }),
    );
    if (answers.every(answer => answer !== null && accepted(answer))) return;
    await sleep(POLL_MS, undefined, { signal }).catch(() => undefined);
  }
};

/**
 * Waits until liveness and readiness both answer `200 {"status":"ok"}`.
 * `degraded` also comes with a 200 and is not accepted. Fails at once with
 * `app-exited` when the process ends, and with `app-not-ready` plus the last
 * answers when `signal` aborts.
 */
export const waitForHealthy = async ({
  origin,
  process: app,
  signal,
}: {
  origin: string;
  process: Observed;
  signal: AbortSignal;
}): Promise<void> =>
  poll({
    accepted: answer => answer.httpStatus === 200 && answer.status === "ok",
    app,
    expected: "both health probes answered “ok”",
    origin,
    paths: ["/api/health", "/api/health/ready"],
    signal,
  });

/** Waits until readiness gives exactly this answer, e.g. 503 `unavailable`. */
export const waitForStatus = async ({
  httpStatus,
  origin,
  process: app,
  signal,
  status,
}: {
  httpStatus: number;
  origin: string;
  process: Observed;
  signal: AbortSignal;
  status: string;
}): Promise<void> =>
  poll({
    accepted: answer =>
      answer.httpStatus === httpStatus && answer.status === status,
    app,
    expected: `readiness answered ${httpStatus} “${status}”`,
    origin,
    paths: ["/api/health/ready"],
    signal,
  });
