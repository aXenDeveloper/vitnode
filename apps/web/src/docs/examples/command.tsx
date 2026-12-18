import {
  CalculatorIcon,
  CalendarIcon,
  CreditCardIcon,
  GearSixIcon,
  SmileyIcon,
  UserIcon,
} from '@phosphor-icons/react/ssr'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@vitnode/core/components/ui/command'

export default function CommandExample() {
  return (
    <Command className="w-full rounded-xl border shadow-md">
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Suggestions">
          <CommandItem>
            <CalendarIcon aria-hidden weight="duotone" />
            <span>Calendar</span>
          </CommandItem>
          <CommandItem>
            <SmileyIcon aria-hidden weight="duotone" />
            <span>Search Emoji</span>
          </CommandItem>
          <CommandItem disabled>
            <CalculatorIcon aria-hidden weight="duotone" />
            <span>Calculator</span>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Settings">
          <CommandItem>
            <UserIcon aria-hidden weight="duotone" />
            <span>Profile</span>
            <CommandShortcut>⌘P</CommandShortcut>
          </CommandItem>
          <CommandItem>
            <CreditCardIcon aria-hidden weight="duotone" />
            <span>Billing</span>
            <CommandShortcut>⌘B</CommandShortcut>
          </CommandItem>
          <CommandItem>
            <GearSixIcon aria-hidden weight="duotone" />
            <span>Settings</span>
            <CommandShortcut>⌘S</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
