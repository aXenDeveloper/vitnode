import {
  ArrowRightIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SealCheckIcon,
  TrashIcon,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@vitnode/core/components/ui/input-group'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@vitnode/core/components/ui/tooltip'

const Row = ({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) => (
  <div className="flex flex-col gap-2 border-b py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
    <span className="text-muted-foreground shrink-0 font-mono text-xs sm:w-28">
      {label}
    </span>
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      {children}
    </div>
  </div>
)

export default function IconsInContext() {
  return (
    <TooltipProvider>
      <div className="not-prose flex w-full flex-col">
        <Row label="leading">
          <Button>
            <PlusIcon aria-hidden data-icon="inline-start" weight="duotone" />
            New post
          </Button>
        </Row>
        <Row label="trailing">
          <Button variant="outline">
            Continue
            <ArrowRightIcon
              aria-hidden
              data-icon="inline-end"
              weight="duotone"
            />
          </Button>
        </Row>
        <Row label="icon only">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button aria-label="Delete post" size="icon" variant="ghost">
                  <TrashIcon aria-hidden weight="duotone" />
                </Button>
              }
            />
            <TooltipContent>Delete post</TooltipContent>
          </Tooltip>
        </Row>
        <Row label="badge">
          <Badge variant="success">
            <SealCheckIcon
              aria-hidden
              data-icon="inline-start"
              weight="duotone"
            />
            Verified
          </Badge>
        </Row>
        <Row label="input">
          <InputGroup className="max-w-xs">
            <InputGroupInput
              aria-label="Search members"
              placeholder="Search members..."
            />
            <InputGroupAddon>
              <MagnifyingGlassIcon aria-hidden weight="duotone" />
            </InputGroupAddon>
          </InputGroup>
        </Row>
      </div>
    </TooltipProvider>
  )
}
