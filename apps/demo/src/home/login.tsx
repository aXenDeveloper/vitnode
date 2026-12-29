import type { ReactNode } from 'react'

import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { demoMessages } from './config'
import { TestAccount } from './test-account'

export default function DemoLogin({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col justify-center gap-3 py-3 sm:gap-4 sm:py-8 [&>div:last-child]:min-h-0 [&>div:last-child]:py-0">
      <RouteMessages namespaces={demoMessages}>
        <div className="mx-auto w-full max-w-120 px-4">
          <TestAccount />
        </div>
      </RouteMessages>
      {children}
    </div>
  )
}
