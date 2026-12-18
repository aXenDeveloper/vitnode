import { Toggle } from '@vitnode/core/components/ui/toggle'
import { TextBIcon } from '@vitnode/core/icons/text-b'

const SIZES = ['sm', 'default', 'lg'] as const

export default function ToggleSizes() {
  return (
    <div className="not-prose flex flex-wrap items-end justify-center gap-6">
      {SIZES.map((size) => (
        <div className="flex flex-col items-center gap-2" key={size}>
          <Toggle aria-label="Bold" size={size} variant="outline">
            <TextBIcon />
          </Toggle>
          <code className="text-muted-foreground font-mono text-xs">
            {size}
          </code>
        </div>
      ))}
    </div>
  )
}
