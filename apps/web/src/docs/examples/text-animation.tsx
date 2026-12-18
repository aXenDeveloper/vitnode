import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { TextReveal } from '@vitnode/core/components/ui/text-animation'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import React from 'react'

export default function TextAnimationExample() {
  const [replays, setReplays] = React.useState(0)

  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-8 text-center">
      <div className="flex flex-col gap-2" key={replays}>
        <TextReveal
          as="h2"
          className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
          text={['A home for your', 'community.']}
        />
        <TextReveal
          blur={6}
          className="text-muted-foreground text-sm leading-relaxed"
          delay={0.6}
          stagger={0.05}
          text="Word by word, with a soft blur."
          yOffset="20%"
        />
      </div>
      <Button
        onClick={() => setReplays((count) => count + 1)}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden="true" />
        Replay
      </Button>
    </Card>
  )
}
