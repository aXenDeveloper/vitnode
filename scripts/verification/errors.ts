/** Why a run stopped. Written to `result.json`, so a value is never reused. */
export type ReasonCode =
  | "app-exited"
  | "app-not-ready"
  | "baseline-unavailable"
  | "build-failed"
  | "candidate-invalid"
  | "cleanup-failed"
  | "command-failed"
  | "control-not-detected"
  | "database-unavailable"
  | "install-failed"
  | "interrupted"
  | "journey-blocked"
  | "journey-failed"
  | "journeys-incomplete"
  | "package-in-checkout"
  | "package-missing"
  | "package-substituted"
  | "package-unexpected"
  | "page-unrecognized"
  | "plan-invalid"
  /** Something this machine lacks, so the run says nothing about VitNode. */
  | "prerequisite-missing"
  | "prompt-unanswered"
  | "scaffold-mismatch"
  | "timeout"
  | "unexpected"
  | "upgrade-mismatch"
  | "usage";

/** A failure with a stable reason and lines that are safe to print. */
export class VerificationError extends Error {
  readonly details: string[];
  readonly reason: ReasonCode;

  constructor(reason: ReasonCode, message: string, details: string[] = []) {
    super(message);
    this.name = "VerificationError";
    this.reason = reason;
    this.details = details;
  }
}

/** Throws `signal`'s reason once a stage ran out of time or was interrupted. */
export const throwIfAborted = (signal: AbortSignal): void => {
  if (!signal.aborted) return;
  if (signal.reason instanceof VerificationError) throw signal.reason;
  throw new VerificationError("timeout", "The deadline for this step passed.");
};
