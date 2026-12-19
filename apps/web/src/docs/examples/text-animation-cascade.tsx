import { ArrowRightIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'
import { TextCascade } from '@vitnode/core/components/ui/text-animation'
import React from 'react'

const statuses = ['Draft', 'In review', 'Published']

export default function TextAnimationCascadeExample() {
  const [status, setStatus] = React.useState(0)

  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-8 text-center">
      <p className="text-lg font-medium">
        Status: <TextCascade text={statuses[status] ?? ''} />
      </p>
      <Button
        onClick={() => setStatus((current) => (current + 1) % statuses.length)}
        size="sm"
        variant="outline"
      >
        <ArrowRightIcon aria-hidden="true" weight="duotone" />
        Next status
      </Button>
    </Card>
  )
}
