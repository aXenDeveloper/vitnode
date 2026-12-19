import { BookmarkIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@vitnode/core/components/ui/tooltip'

export default function TooltipDemo() {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button aria-label="Bookmark thread" size="icon" variant="outline">
            <BookmarkIcon aria-hidden weight="duotone" />
          </Button>
        }
      />
      <TooltipContent>Bookmark thread</TooltipContent>
    </Tooltip>
  )
}
