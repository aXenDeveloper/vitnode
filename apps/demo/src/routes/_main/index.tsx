import { createFileRoute, redirect } from '@tanstack/react-router'
import { localizeHref } from '@vitnode/core/tanstack/i18n'

export const Route = createFileRoute('/_main/')({
  beforeLoad: ({ context }) => {
    // oxlint-disable-next-line typescript/only-throw-error
    throw redirect({
      href: localizeHref('/forum', context.locale),
      replace: true,
    })
  },
})
