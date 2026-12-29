import { AdminRequestError } from "@/views/admin/admin-request";

/** The JSON body of a route's success responses. */
export type SuccessJson<TResponse extends Response> = Awaited<
  ReturnType<Exclude<TResponse, { ok: false }>["json"]>
>;

/**
 * The JSON body of an admin read, typed by the route's success response.
 *
 * @throws {AdminRequestError} When the API refused it, naming the `screen`.
 */
export const readAdminJson = async <TResponse extends Response>(
  response: TResponse,
  screen: string,
  detail?: string,
): Promise<SuccessJson<TResponse>> => {
  if (!response.ok) {
    throw new AdminRequestError(response.status, screen, detail);
  }

  return (await response.json()) as SuccessJson<TResponse>;
};
