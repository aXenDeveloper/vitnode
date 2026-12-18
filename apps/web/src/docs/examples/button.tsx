import { Button } from '@vitnode/core/components/ui/button'
import { ArrowBendUpLeftIcon } from '@vitnode/core/icons/arrow-bend-up-left'
import { ArrowRightIcon } from '@vitnode/core/icons/arrow-right'
import { CheckCircleIcon } from '@vitnode/core/icons/check-circle'
import { EyeIcon } from '@vitnode/core/icons/eye'
import { PaperPlaneTiltIcon } from '@vitnode/core/icons/paper-plane-tilt'
import { PencilIcon } from '@vitnode/core/icons/pencil'
import { TrashIcon } from '@vitnode/core/icons/trash'
import { WarningIcon } from '@vitnode/core/icons/warning'

export default function ButtonExample() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Button>
        <PaperPlaneTiltIcon />
        Post reply
      </Button>
      <Button variant="secondary">
        <PencilIcon />
        Edit
      </Button>
      <Button variant="outline">
        <EyeIcon />
        Preview
      </Button>
      <Button variant="ghost">
        <ArrowBendUpLeftIcon />
        Quote
      </Button>
      <Button variant="link">
        View thread
        <ArrowRightIcon />
      </Button>
      <Button variant="success">
        <CheckCircleIcon />
        Approve
      </Button>
      <Button variant="warning">
        <WarningIcon />
        Unpublish
      </Button>
      <Button variant="destructive">
        <TrashIcon />
        Delete
      </Button>
    </div>
  )
}
