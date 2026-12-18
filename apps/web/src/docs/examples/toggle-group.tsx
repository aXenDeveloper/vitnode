import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vitnode/core/components/ui/toggle-group'
import { TextBIcon } from '@vitnode/core/icons/text-b'
import { TextItalicIcon } from '@vitnode/core/icons/text-italic'
import { TextUnderlineIcon } from '@vitnode/core/icons/text-underline'

export default function ToggleGroupDemo() {
  return (
    <ToggleGroup
      aria-label="Text formatting"
      className="not-prose"
      multiple
      variant="outline"
    >
      <ToggleGroupItem aria-label="Bold" value="bold">
        <TextBIcon />
      </ToggleGroupItem>
      <ToggleGroupItem aria-label="Italic" value="italic">
        <TextItalicIcon />
      </ToggleGroupItem>
      <ToggleGroupItem aria-label="Underline" value="underline">
        <TextUnderlineIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
