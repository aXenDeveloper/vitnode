import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_main/')({
  beforeLoad: () => {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({ to: '/docs/$', params: { _splat: 'dev' }, replace: true })
  },
})
