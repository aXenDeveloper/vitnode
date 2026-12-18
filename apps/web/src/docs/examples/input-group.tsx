import { MagnifyingGlassIcon as Search } from '@phosphor-icons/react/ssr'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from '@vitnode/core/components/ui/input-group'

export default function InputGroupDemo() {
  return (
    <div className="not-prose flex w-full flex-col gap-8">
      <InputGroup>
        <InputGroupInput aria-label="Search" placeholder="Search..." />
        <InputGroupAddon>
          <Search aria-hidden weight="duotone" />
        </InputGroupAddon>
        <InputGroupAddon align="inline-end">12 results</InputGroupAddon>
      </InputGroup>

      <InputGroup>
        <InputGroupTextarea
          aria-label="Describe the issue"
          className="min-h-24 resize-none"
          placeholder="I'm having an issue with the login button on mobile."
          rows={6}
        />
        <InputGroupAddon align="block-end">
          <InputGroupText className="tabular-nums">
            0 of 500 characters
          </InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </div>
  )
}
