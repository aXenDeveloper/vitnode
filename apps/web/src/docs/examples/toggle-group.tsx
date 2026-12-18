import {
  TextBIcon,
  TextItalicIcon,
  TextUnderlineIcon,
} from '@phosphor-icons/react/ssr'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vitnode/core/components/ui/toggle-group'

export default function ToggleGroupDemo() {
  return (
    <ToggleGroup
      aria-label="Text formatting"
      className="not-prose"
      multiple
      variant="outline"
    >
      <ToggleGroupItem aria-label="Bold" value="bold">
        <TextBIcon aria-hidden weight="duotone" />
      </ToggleGroupItem>
      <ToggleGroupItem aria-label="Italic" value="italic">
        <TextItalicIcon aria-hidden weight="duotone" />
      </ToggleGroupItem>
      <ToggleGroupItem aria-label="Underline" value="underline">
        <TextUnderlineIcon aria-hidden weight="duotone" />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
