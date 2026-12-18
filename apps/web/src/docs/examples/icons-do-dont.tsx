import {
  BellIcon,
  CheckIcon,
  EnvelopeIcon,
  GearSixIcon,
  GitBranchIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react/ssr'
import { Button, buttonVariants } from '@vitnode/core/components/ui/button'

import { GitHubIcon } from '@/site/marketing/shared'

const Verdict = ({ good }: { good: boolean }) => (
  <span
    className={`flex items-center gap-1 text-xs font-medium ${good ? 'text-success' : 'text-destructive'}`}
  >
    {good ? (
      <CheckIcon aria-hidden className="size-3.5" weight="duotone" />
    ) : (
      <XIcon aria-hidden className="size-3.5" weight="duotone" />
    )}
    {good ? 'Do' : "Don't"}
  </span>
)

const Example = ({
  caption,
  children,
  good,
}: {
  caption: string
  children: React.ReactNode
  good: boolean
}) => (
  <figure className="bg-card flex flex-col gap-3 rounded-lg border p-3">
    <Verdict good={good} />
    <div className="flex min-h-16 items-center justify-center gap-2">
      {children}
    </div>
    <figcaption className="text-muted-foreground text-xs leading-relaxed">
      {caption}
    </figcaption>
  </figure>
)

export default function IconsDoDont() {
  return (
    <div className="not-prose grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
      <Example
        caption='Give icon-only buttons an aria-label, like "Delete post".'
        good
      >
        <Button aria-label="Delete post" size="icon" variant="outline">
          <TrashIcon aria-hidden weight="duotone" />
        </Button>
      </Example>
      <Example
        caption="Ship a bare icon and hope everyone reads trash cans."
        good={false}
      >
        <span
          aria-hidden
          className={buttonVariants({ size: 'icon', variant: 'outline' })}
        >
          <TrashIcon aria-hidden weight="duotone" />
        </span>
      </Example>
      <Example caption="Use the real brand mark as an SVG." good>
        <Button variant="outline">
          <GitHubIcon />
          GitHub
        </Button>
      </Example>
      <Example
        caption="Use a generic icon in place of a brand mark."
        good={false}
      >
        <Button variant="outline">
          <GitBranchIcon aria-hidden weight="duotone" />
          GitHub
        </Button>
      </Example>
      <Example caption="Use a consistent icon size in a row." good>
        <EnvelopeIcon aria-hidden className="size-5" weight="duotone" />
        <BellIcon aria-hidden className="size-5" weight="duotone" />
        <GearSixIcon aria-hidden className="size-5" weight="duotone" />
      </Example>
      <Example caption="Mix icon sizes in the same toolbar." good={false}>
        <EnvelopeIcon aria-hidden className="size-4" weight="duotone" />
        <BellIcon aria-hidden className="size-6" weight="duotone" />
        <GearSixIcon aria-hidden className="size-5" weight="duotone" />
      </Example>
    </div>
  )
}
