import { isIdentityConfirmationCancelled } from "@/lib/fetcher/identity-confirmation";

export interface AdminMutationError {
  /** See {@link isAdminConfirmationCancelled}. */
  cancelled?: true;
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

/** The `{ error }` code of a refused request (`AdminMutationError.message`), if it has one. */
export const adminErrorCodeOf = (
  message: string | undefined,
): null | string => {
  if (!message) return null;
  try {
    const body = JSON.parse(message) as unknown;

    return typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : null;
  } catch {
    return null;
  }
};

/**
 * Whether the admin closed the "confirm it's you" dialog, so the request was
 * never carried out. Leave the form as it is and show no error.
 */
export const isAdminConfirmationCancelled = ({
  cancelled,
}: AdminMutationError): boolean => cancelled === true;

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
  /** The success status, or every status that counts as one. */
  expected: number | readonly number[];

  parse: (response: Response) => Promise<TData> | TData;
  request: () => Promise<Response>;
}): Promise<AdminMutationResult<TData>> => {
  try {
    const response = await request();
    const ok =
      typeof expected === "number"
        ? response.status === expected
        : expected.includes(response.status);
    if (!ok) {
      return {
        error: {
          ...(isIdentityConfirmationCancelled(response)
            ? { cancelled: true as const }
            : {}),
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
