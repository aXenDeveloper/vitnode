import { Slider } from '@vitnode/core/components/ui/slider'
import { Volume1Icon, Volume2Icon } from 'lucide-react'

export default function SliderExample() {
  return (
    <div className="not-prose flex w-full max-w-sm items-center gap-3">
      <Volume1Icon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
      />
      <Slider aria-label="Volume" defaultValue={40} showValue />
      <Volume2Icon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
      />
    </div>
  )
}
