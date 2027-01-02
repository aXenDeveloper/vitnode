/** What one request was answered with. */
export interface TrialAnswer {
  body: unknown;
  /** `POST /api/…`, for messages. */
  request: string;
  status: number;
}

/** One line of the result: what was tried, and how it went. */
export interface TrialLine {
  label: string;
  text: string;
}

export interface TrialResult {
  /** How much of everything the site holds, which the trial left as it was. */
  inventory?: string;
  lines: TrialLine[];
  /** What behaves differently from what is declared. */
  problems: string[];
}

/** Ends one part of the trial, for a reason that is no mistake of the app. */
export class TrialSkipped extends Error {
  override readonly name = "TrialSkipped";
}

/** Refusals that say nothing about the permission that was asked for. */
const BLOCKED: Readonly<Record<string, string>> = {
  IDENTITY_CONFIRMATION_REQUIRED: "it asks to confirm the identity first",
  MFA_ENROLLMENT_REQUIRED: "the role has to set up two-factor sign-in first",
  SITE_READ_ONLY: "the site is read-only",
  TERMS_ACCEPTANCE_REQUIRED: "new Terms have to be accepted first",
};

const field = (body: unknown, name: string): unknown =>
  typeof body === "object" && body !== null
    ? Reflect.get(body, name)
    : undefined;

const MAX_MESSAGE = 120;

/** The sentence an answer gives, without the JSON around it. */
export const messageOf = ({ body }: Pick<TrialAnswer, "body">): string => {
  const issues = field(body, "issues");
  const issue: unknown = Array.isArray(issues) ? issues[0] : undefined;
  const text = [
    field(body, "message"),
    field(issue, "message"),
    field(body, "error"),
    field(body, "code"),
    body,
  ].find((value): value is string => typeof value === "string" && value !== "");
  const line = (text ?? "").trim().split("\n")[0].replace(/\.$/, "");

  return line.length > MAX_MESSAGE ? `${line.slice(0, MAX_MESSAGE)}…` : line;
};

/** Why an answer says nothing about what was asked, or `null`. */
export const blockedBy = ({ body, status }: TrialAnswer): null | string => {
  if (status === 429) return "the rate limit is used up";
  if (status === 503) return "the site is offline for visitors";
  const code = field(body, "code");

  return typeof code === "string" ? (BLOCKED[code] ?? null) : null;
};

const either = (values: readonly number[]): string => values.join(" or ");

/** Compares answers with what the app declares. */
export class TrialFindings {
  readonly problems: string[] = [];

  /**
   * Whether the answer has one of the expected statuses. Another one is a
   * problem, unless it has nothing to do with the question.
   *
   * @throws {TrialSkipped} When something else refused the request first.
   */
  expect(
    answer: TrialAnswer,
    expected: readonly number[],
    who: string,
  ): boolean {
    if (expected.includes(answer.status)) return true;
    const blocked = blockedBy(answer);
    if (blocked !== null) throw new TrialSkipped(blocked);
    const message = messageOf(answer);
    this.problem(
      `${answer.request} as ${who}: expected ${either(expected)}, got ${String(answer.status)}${message === "" ? "" : ` (${message})`}`,
    );

    return false;
  }

  problem(text: string): void {
    if (!this.problems.includes(text)) this.problems.push(text);
  }

  /** Runs one part. What it throws ends that part only. */
  async part(
    label: string,
    run: () => Promise<readonly string[]>,
  ): Promise<TrialLine | null> {
    try {
      const phrases = await run();

      return phrases.length === 0 ? null : { label, text: phrases.join(". ") };
    } catch (error) {
      if (error instanceof TrialSkipped) {
        return { label, text: `not tried: ${error.message}` };
      }
      this.problem(
        `${label} could not be tried: ${error instanceof Error ? error.message : String(error)}`,
      );

      return null;
    }
  }
}

/** `a, b and c`. */
export const listed = (values: readonly string[], last = "and"): string =>
  values.length < 2
    ? values.join("")
    : `${values.slice(0, -1).join(", ")} ${last} ${values.at(-1) ?? ""}`;
