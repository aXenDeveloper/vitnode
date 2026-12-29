/** Only the local seed is an administrator. The public demo account is a member. */
export const adminPrefill = (
  pathname: string,
  development: boolean,
  account: { email: string; password: string } | undefined,
) =>
  development && (pathname === '/admin' || pathname === '/admin/')
    ? account
    : undefined
