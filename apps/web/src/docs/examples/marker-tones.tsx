import {
  ChatIcon as MessageSquare,
  CheckCircleIcon as CircleCheck,
  InfoIcon as Info,
  WarningCircleIcon as CircleAlert,
  XCircleIcon as CircleX,
} from '@phosphor-icons/react/ssr'
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from '@vitnode/core/components/ui/marker'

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
            <Icon aria-hidden weight="duotone" />
          </MarkerIcon>
          <MarkerContent>{text}</MarkerContent>
        </Marker>
      ))}
    </div>
  )
}
