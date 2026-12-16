export interface AdminMutationError {
  message?: string;
  status: number;
}

export type AdminMutationResult<TData> =
  | { data: TData }
  | { error: AdminMutationError };

/** A thrown `500`, an unreachable API, and a rejected fetch all land here. */
export const ADMIN_MUTATION_UNREACHABLE = 500;

export const isAdminMutationError = <TData>(
  result: AdminMutationResult<TData>,
): result is { error: AdminMutationError } => "error" in result;

/**
 * Whether a refused change is one the administrator chose not to confirm in
 * the AdminCP confirmation dialog (or could not: no method, session ended).
 * Nothing was saved, and the dialog already said why - so the screen shows no
 * error of its own and keeps the form as it was.
 */
export const isAdminReauthDeclined = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) return false;
  const { message, status } = error as Partial<AdminMutationError>;

  return (
    status === 403 &&
    typeof message === "string" &&
    adminErrorBodyOf<{ code: string }>(message)?.code ===
      "ADMIN_REAUTH_REQUIRED"
  );
};

/**
 * Reads the JSON error body of a refused request (`AdminMutationError.message`),
 * or `null` when it has none. Trusts the route's documented error schema.
 */
export const adminErrorBodyOf = <TBody extends { code: string }>(
  message: string | undefined,
): null | TBody => {
  if (!message) return null;
  try {
    const body = JSON.parse(message) as unknown;

    return typeof body === "object" && body !== null && "code" in body
      ? (body as TBody)
      : null;
  } catch {
    return null;
  }
};

const readErrorMessage = async (
  response: Response,
): Promise<string | undefined> => {
  try {
    const text = await response.text();

    return text.trim() === "" ? undefined : text;
  } catch {
    return undefined;
  }
};

export const runAdminApiMutation = async <TData>({
  expected,
  parse,
  request,
}: {
  expected: number;

  parse: (response: Response) => Promise<TData> | TData;
  request: () => Promise<Response>;
}): Promise<AdminMutationResult<TData>> => {
  try {
    const response = await request();
    if (response.status !== expected) {
      return {
        error: {
          message: await readErrorMessage(response),
          status: response.status,
        },
      };
    }

    return { data: await parse(response) };
  } catch (error) {
    // The one place a caller cannot see: the status it gets back says only
    // "unreachable", and this is what says *why*.
    // oxlint-disable-next-line no-console
    console.error("[admin] a mutation could not be sent", error);

    return { error: { status: ADMIN_MUTATION_UNREACHABLE } };
  }
};
