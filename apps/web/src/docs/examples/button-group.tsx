import {
  TextAlignCenterIcon as AlignCenter,
  TextAlignLeftIcon as AlignLeft,
  TextAlignRightIcon as AlignRight,
  ArchiveIcon as Archive,
  ArrowLeftIcon as ArrowLeft,
  CalendarDotsIcon as CalendarClock,
  CaretDownIcon as ChevronDown,
  ClockIcon as Clock,
  FlagIcon as Flag,
  MinusIcon as Minus,
  PlusIcon as Plus,
  MagnifyingGlassIcon as Search,
  TrashIcon as Trash2,
  MagnifyingGlassPlusIcon as ZoomIn,
  MagnifyingGlassMinusIcon as ZoomOut,
} from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
} from '@vitnode/core/components/ui/button-group'
import { Card } from '@vitnode/core/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@vitnode/core/components/ui/dropdown-menu'
import { Input } from '@vitnode/core/components/ui/input'
import React from 'react'

const QuantityStepper = () => {
  const [quantity, setQuantity] = React.useState(1)

  return (
    <ButtonGroup aria-label="Quantity">
      <Button
        aria-label="Decrease quantity"
        disabled={quantity <= 1}
        onClick={() => setQuantity((value) => value - 1)}
        size="icon"
        variant="outline"
      >
        <Minus aria-hidden weight="duotone" />
      </Button>
      <ButtonGroupText
        aria-live="polite"
        className="bg-card min-w-12 justify-center tabular-nums"
      >
        {quantity}
      </ButtonGroupText>
      <Button
        aria-label="Increase quantity"
        disabled={quantity >= 9}
        onClick={() => setQuantity((value) => value + 1)}
        size="icon"
        variant="outline"
      >
        <Plus aria-hidden weight="duotone" />
      </Button>
    </ButtonGroup>
  )
}

export default function ButtonGroupExample() {
  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-6 md:p-8">
      <ButtonGroup
        aria-label="Message actions"
        className="flex-wrap justify-center"
      >
        <ButtonGroup>
          <Button aria-label="Go back" size="icon" variant="outline">
            <ArrowLeft aria-hidden weight="duotone" />
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline">
            <Archive aria-hidden data-icon="inline-start" weight="duotone" />
            Archive
          </Button>
          <Button aria-label="Report" size="icon" variant="outline">
            <Flag aria-hidden weight="duotone" />
          </Button>
        </ButtonGroup>
        <ButtonGroup>
          <Button variant="outline">
            <Clock aria-hidden data-icon="inline-start" weight="duotone" />
            Snooze
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label="More snooze options"
                  size="icon"
                  variant="outline"
                />
              }
            >
              <ChevronDown aria-hidden weight="duotone" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuGroup>
                <DropdownMenuItem>
                  <Clock aria-hidden weight="duotone" />
                  Later today
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <CalendarClock aria-hidden weight="duotone" />
                  Next week
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 aria-hidden weight="duotone" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </ButtonGroup>
      </ButtonGroup>

      <ButtonGroup aria-label="Search members" className="w-full max-w-sm">
        <Input aria-label="Search members" placeholder="Search members..." />
        <Button aria-label="Search" size="icon" variant="outline">
          <Search aria-hidden weight="duotone" />
        </Button>
      </ButtonGroup>

      <div className="flex flex-wrap items-center justify-center gap-6">
        <ButtonGroup aria-label="Text alignment">
          <Button aria-label="Align left" size="icon" variant="secondary">
            <AlignLeft aria-hidden weight="duotone" />
          </Button>
          <ButtonGroupSeparator />
          <Button aria-label="Align center" size="icon" variant="secondary">
            <AlignCenter aria-hidden weight="duotone" />
          </Button>
          <ButtonGroupSeparator />
          <Button aria-label="Align right" size="icon" variant="secondary">
            <AlignRight aria-hidden weight="duotone" />
          </Button>
        </ButtonGroup>

        <QuantityStepper />

        <ButtonGroup aria-label="Zoom" orientation="vertical">
          <Button aria-label="Zoom in" size="icon-sm" variant="outline">
            <ZoomIn aria-hidden weight="duotone" />
          </Button>
          <Button aria-label="Zoom out" size="icon-sm" variant="outline">
            <ZoomOut aria-hidden weight="duotone" />
          </Button>
        </ButtonGroup>
      </div>
    </Card>
  )
}
