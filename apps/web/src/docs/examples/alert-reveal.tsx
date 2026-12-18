import { ArrowCounterClockwiseIcon, KeyIcon } from '@phosphor-icons/react/ssr'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@vitnode/core/components/ui/alert'
import { AlertReveal } from '@vitnode/core/components/ui/alert-reveal'
import { Button } from '@vitnode/core/components/ui/button'
import React from 'react'

export default function AlertRevealExample() {
  const [attempts, setAttempts] = React.useState(0)

  return (
    <div className="not-prose mx-auto w-full max-w-sm">
      <AlertReveal className="pb-4" shakeKey={attempts}>
        {attempts > 0 ? (
          <Alert variant="destructive">
            <AlertTitle>That code didn&apos;t work</AlertTitle>
            <AlertDescription>Check the code and try again.</AlertDescription>
          </Alert>
        ) : null}
      </AlertReveal>

      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => setAttempts((current) => current + 1)} size="sm">
          <KeyIcon aria-hidden="true" weight="duotone" />
          Try a wrong code
        </Button>
        <Button
          disabled={attempts === 0}
          onClick={() => setAttempts(0)}
          size="sm"
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden="true" weight="duotone" />
          Clear
        </Button>
      </div>
    </div>
  )
}
