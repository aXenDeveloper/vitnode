import { ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { TextScramble } from '@vitnode/core/components/ui/text-animation'
import React from 'react'

const steps = ['Checking the database', 'Running migrations', 'Ready to go']

export default function TextAnimationScrambleExample() {
  const [step, setStep] = React.useState(0)

  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-8 text-center">
      <TextScramble
        className="font-mono text-lg font-medium"
        text={steps[step] ?? ''}
      />
      <Button
        onClick={() => setStep((current) => (current + 1) % steps.length)}
        size="sm"
        variant="outline"
      >
        <ArrowRightIcon aria-hidden="true" weight="duotone" />
        Next step
      </Button>
    </Card>
  )
}
