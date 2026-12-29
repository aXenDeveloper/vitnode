/**
 * Why an account wasn't imported.
 *
 * - `invalid`: a value of the wrong type or out of its range, such as a join
 *   date in the future.
 * - `not_allowed`: a key an import can't set, such as `id` or `ipAddress`.
 * - `password_unsupported`: sign-in can't check this stored password.
 * - `email_taken`: an account has the address, or another spelling of it.
 * - `name_taken`: an account has the name, or one with the same name code.
 * - `role_unknown`: no such role.
 * - `role_not_allowed`: a root, guest or staff role.
 * - `role_repeated`: a role named twice, also as primary and secondary.
 * - `language_unknown`, `language_disabled`: the app doesn't have the language,
 *   or its config turns it off.
 * - `no_administrator`: nobody holds a root role yet.
 * - `totp_unavailable`: the database can't hold an imported authenticator: a
 *   migration or the key that seals it is missing.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type AccountImportErrorCode =
  | "email_taken"
  | "invalid"
  | "language_disabled"
  | "language_unknown"
  | "name_taken"
  | "no_administrator"
  | "not_allowed"
  | "password_unsupported"
  | "role_not_allowed"
  | "role_repeated"
  | "role_unknown"
  | "totp_unavailable"
  | "transaction_required";

/**
 * An account was refused. Thrown before anything is written, so the caller's
 * transaction stays usable. The message never quotes the address, the name or
 * the password, nor anything of an authenticator.
 */
export class AccountImportError extends Error {
  constructor(
    code: AccountImportErrorCode,
    message: string,
    {
      field = null,
      roleIds = [],
      userIds = [],
    }: {
      field?: null | string;
      roleIds?: readonly number[];
      userIds?: readonly number[];
    } = {},
  ) {
    super(message);
    this.name = "AccountImportError";
    this.code = code;
    this.field = field;
    this.roleIds = roleIds;
    this.userIds = userIds;
  }

  readonly code: AccountImportErrorCode;
  /** The refused key, such as `birthday` or `secondaryRoleIds.0`. */
  readonly field: null | string;
  /** With a `role_…` code, every role it is about. */
  readonly roleIds: readonly number[];
  /**
   * With `email_taken` or `name_taken`, the accounts in the way. It is no proof
   * that one of them belongs to the same person.
   */
  readonly userIds: readonly number[];
}
