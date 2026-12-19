import {
  ArrowBendUpLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  EyeIcon,
  PaperPlaneTiltIcon,
  PencilIcon,
  TrashIcon,
  WarningIcon,
} from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'

export default function ButtonExample() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Button>
        <PaperPlaneTiltIcon aria-hidden weight="duotone" />
        Post reply
      </Button>
      <Button variant="secondary">
        <PencilIcon aria-hidden weight="duotone" />
        Edit
      </Button>
      <Button variant="outline">
        <EyeIcon aria-hidden weight="duotone" />
        Preview
      </Button>
      <Button variant="ghost">
        <ArrowBendUpLeftIcon aria-hidden weight="duotone" />
        Quote
      </Button>
      <Button variant="link">
        View thread
        <ArrowRightIcon aria-hidden weight="duotone" />
      </Button>
      <Button variant="success">
        <CheckCircleIcon aria-hidden weight="duotone" />
        Approve
      </Button>
      <Button variant="warning">
        <WarningIcon aria-hidden weight="duotone" />
        Unpublish
      </Button>
      <Button variant="destructive">
        <TrashIcon aria-hidden weight="duotone" />
        Delete
      </Button>
    </div>
  )
}
