/** The `code` of the `403` a read-only site answers a write with. Browser-safe. */
export const READ_ONLY_ERROR_CODE = "SITE_READ_ONLY";

/** Whether a response body is the `403` of a read-only site. Browser-safe. */
export const isReadOnlyError = (body: unknown): boolean =>
  typeof body === "object" &&
  body !== null &&
  "code" in body &&
  body.code === READ_ONLY_ERROR_CODE;
