import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { TextReveal } from '@vitnode/core/components/ui/text-animation'
import React from 'react'

export default function TextAnimationLettersExample() {
  const [replays, setReplays] = React.useState(0)

  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-8 text-center">
      <TextReveal
        as="p"
        className="text-3xl font-semibold tracking-tight"
        key={replays}
        split="char"
        stagger={0.03}
        text="Welcome back!"
      />
      <Button
        onClick={() => setReplays((count) => count + 1)}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden="true" weight="duotone" />
        Replay
      </Button>
    </Card>
  )
}
