import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from '@vitnode/core/components/ui/marker'
import { ChatIcon as MessageSquare } from '@vitnode/core/icons/chat'
import { CheckCircleIcon as CircleCheck } from '@vitnode/core/icons/check-circle'
import { InfoIcon as Info } from '@vitnode/core/icons/info'
import { WarningCircleIcon as CircleAlert } from '@vitnode/core/icons/warning-circle'
import { XCircleIcon as CircleX } from '@vitnode/core/icons/x-circle'

const tones = [
  {
    tone: 'neutral',
    icon: MessageSquare,
    text: '12 new replies since you left',
  },
  { tone: 'info', icon: Info, text: 'Replies are sorted by votes' },
  { tone: 'success', icon: CircleCheck, text: 'Backup finished in 42s' },
  { tone: 'warning', icon: CircleAlert, text: 'License expires in 3 days' },
  { tone: 'destructive', icon: CircleX, text: 'Email delivery failed' },
] as const

export default function MarkerTonesExample() {
  return (
    <div className="not-prose flex w-full flex-col gap-4">
      {tones.map(({ tone, icon: Icon, text }) => (
        <Marker key={tone} tone={tone}>
          <MarkerIcon>
            <Icon />
          </MarkerIcon>
          <MarkerContent>{text}</MarkerContent>
        </Marker>
      ))}
    </div>
  )
}
