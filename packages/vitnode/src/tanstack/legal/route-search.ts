/*
 * Search normalizers of the legal pages. Their own module because
 * `routes.tsx` imports them and is read by the build in Node.
 */

export interface LegalChangesSearch {
  /** The earlier version to compare against; the previous one when absent. */
  from?: number;
}

/** `?from=N`, keeping only a positive integer. */
export const normalizeLegalChangesSearch = (
  input: Record<string, unknown>,
): LegalChangesSearch => {
  const from = Number(input.from);

  return Number.isInteger(from) && from >= 1 ? { from } : {};
};

export interface TermsAcceptSearch {
  /** Where to resume after accepting; sanitized where it is used. */
  returnTo?: string;
}

export const normalizeTermsAcceptSearch = (
  input: Record<string, unknown>,
): TermsAcceptSearch =>
  typeof input.returnTo === "string" && input.returnTo !== ""
    ? { returnTo: input.returnTo }
    : {};
