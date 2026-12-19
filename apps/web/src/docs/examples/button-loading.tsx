import { FloppyDiskIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import React from 'react'
import { toast } from 'sonner'

export default function ButtonLoading() {
  const [isLoading, setIsLoading] = React.useState(false)

  const save = () => {
    setIsLoading(true)
    window.setTimeout(() => {
      setIsLoading(false)
      toast.success('Settings saved', {
        description: 'Your forum settings are live.',
      })
    }, 1500)
  }

  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Button isLoading={isLoading} onClick={save}>
        <FloppyDiskIcon aria-hidden weight="duotone" />
        Save changes
      </Button>
      <Button isLoading variant="outline">
        Always loading
      </Button>
    </div>
  )
}
