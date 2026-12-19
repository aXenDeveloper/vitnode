import {
  ArrowUpRightIcon as ArrowUpRight,
  ClockIcon as Clock,
  SealCheckIcon as BadgeCheck,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'

export default function BadgeIconExample() {
  return (
    <div className="not-prose flex flex-wrap justify-center gap-2">
      <Badge variant="success">
        <BadgeCheck aria-hidden data-icon="inline-start" weight="duotone" />
        Verified
      </Badge>
      <Badge variant="warning">
        <Clock aria-hidden data-icon="inline-start" weight="duotone" />
        Scheduled
      </Badge>
      <Badge variant="outline">
        Changelog
        <ArrowUpRight aria-hidden data-icon="inline-end" weight="duotone" />
      </Badge>
    </div>
  )
}
