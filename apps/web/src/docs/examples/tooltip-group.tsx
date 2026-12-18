import { Button } from '@vitnode/core/components/ui/button'
import {
  TooltipGroup,
  TooltipGroupTrigger,
} from '@vitnode/core/components/ui/tooltip'
import { ImageIcon } from '@vitnode/core/icons/image'
import { LinkIcon } from '@vitnode/core/icons/link'
import { TextBIcon } from '@vitnode/core/icons/text-b'
import { TextItalicIcon } from '@vitnode/core/icons/text-italic'
import { TextUnderlineIcon } from '@vitnode/core/icons/text-underline'

const tools = [
  { icon: TextBIcon, label: 'Bold' },
  { icon: TextItalicIcon, label: 'Italic' },
  { icon: TextUnderlineIcon, label: 'Underline' },
  { icon: LinkIcon, label: 'Insert link' },
  { icon: ImageIcon, label: 'Add an image from your files' },
]

export default function TooltipGroupExample() {
  return (
    <TooltipGroup>
      <div
        aria-label="Formatting"
        className="bg-card flex items-center gap-1 rounded-lg border p-1 shadow-xs"
        role="toolbar"
      >
        {tools.map(({ icon: Icon, label }) => (
          <TooltipGroupTrigger
            content={label}
            key={label}
            render={
              <Button aria-label={label} size="icon-sm" variant="ghost" />
            }
          >
            <Icon />
          </TooltipGroupTrigger>
        ))}
      </div>
    </TooltipGroup>
  )
}
