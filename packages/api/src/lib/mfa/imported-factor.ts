/**
 * The `purpose` an imported authenticator is sealed for until it is replaced.
 * It differs from the one of an ordinary secret, so a server that doesn't know
 * about rotation can't open it: during a mixed rollout, or after a rollback,
 * its sign-in fails instead of accepting the old code.
 */
export const importedTotpPurpose = (userId: number): string =>
  `mfa:${userId}:imported`;
