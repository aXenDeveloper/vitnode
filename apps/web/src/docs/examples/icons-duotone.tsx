import { BellIcon } from '@vitnode/core/icons/bell'
import { ChatCircleIcon } from '@vitnode/core/icons/chat-circle'
import { HeartIcon } from '@vitnode/core/icons/heart'

const COLORS = ['text-foreground', 'text-primary', 'text-destructive'] as const

export default function IconsDuotone() {
  return (
    <div className="not-prose grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
      {COLORS.map((color) => (
        <figure
          className="bg-card flex flex-col gap-3 rounded-lg border p-4"
          key={color}
        >
          <figcaption className="text-muted-foreground font-mono text-xs">
            {color}
          </figcaption>
          <div className={`flex items-center gap-3 ${color}`}>
            <HeartIcon className="size-6" />
            <ChatCircleIcon className="size-6" />
            <BellIcon className="size-6" />
          </div>
        </figure>
      ))}
    </div>
  )
}
