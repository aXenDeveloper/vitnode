export const demoMessages = ['core.global', 'site.demo', 'site.menu'] as const

// The local seed is an administrator. A public demo needs its own member.
const email: string | undefined = import.meta.env.DEV
  ? 'test@test.com'
  : import.meta.env.VITE_DEMO_MEMBER_EMAIL
const password: string | undefined = import.meta.env.DEV
  ? 'Test123!'
  : // The public demo member's sign-in, shown to visitors on purpose.
    // react-doctor-disable-next-line react-doctor/public-env-secret-name
    import.meta.env.VITE_DEMO_MEMBER_PASSWORD

/** Fills in the sign-in form. Reaches the browser. */
export const demoAccount = email && password ? { email, password } : undefined
