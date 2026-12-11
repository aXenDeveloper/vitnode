import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { PackageManager } from './use-package-manager'

export const INSTALL_COMMAND = 'npx create-vitnode-app@canary'

/** The command that creates a VitNode app, for each package manager. */
export const CREATE_APP_COMMANDS = {
  bun: 'bun create vitnode-app@canary',
  npm: INSTALL_COMMAND,
  pnpm: 'pnpm create vitnode-app@canary',
} satisfies Record<PackageManager, string>

const COPIED_MS = 1500

export const InstallCommand = ({
  className,
  command = INSTALL_COMMAND,
  copiedLabel,
  copyLabel,
  isMultiline = false,
  onCopy,
  prefix = '$',
  typed,
}: {
  className?: string
  /** The text shown and copied. Defaults to the create-app command. */
  command?: string
  copiedLabel: string
  copyLabel: string
  /** Lets a long text wrap onto more lines on a narrow screen. */
  isMultiline?: boolean
  /** Runs after the text has reached the clipboard. */
  onCopy?: () => void
  /** The prompt character drawn before the text. */
  prefix?: string
  /**
   * How many characters of the text are drawn, for typing it out. The rest
   * keeps its room, so the card never changes size, and the whole text is
   * still what gets copied and read out. Leave it out to draw all of it.
   */
  typed?: number
}) => {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
    },
    [],
  )

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command)
    } catch {
      return
    }

    setIsCopied(true)
    onCopy?.()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setIsCopied(false)
    }, COPIED_MS)
  }

  return (
    <Card
      className={cn(
        'w-fit max-w-full flex-row items-center gap-2 pr-1 pl-4 font-mono',
        isMultiline ? 'min-h-11 py-1' : 'h-11 py-0',
        className,
      )}
    >
      <span aria-hidden className="text-muted-foreground select-none">
        {prefix}
      </span>
      <code
        className={cn(
          'min-w-0 flex-1',
          isMultiline ? 'text-sm leading-relaxed wrap-anywhere' : 'truncate',
        )}
      >
        {typed === undefined ? (
          command
        ) : (
          <>
            <span className="sr-only">{command}</span>
            <span aria-hidden>{command.slice(0, typed)}</span>
            <span aria-hidden className="mk-anim-caret text-primary">
              ▍
            </span>
            <span aria-hidden className="invisible">
              {command.slice(typed + 1)}
            </span>
          </>
        )}
      </code>
      <button
        aria-label={isCopied ? copiedLabel : copyLabel}
        className="mk-press text-muted-foreground hover:text-foreground hover:bg-muted relative flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors before:absolute before:-inset-1"
        onClick={() => void handleCopy()}
        type="button"
      >
        {isCopied ? (
          <Check aria-hidden className="text-primary size-4" />
        ) : (
          <Copy aria-hidden className="size-4" />
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {isCopied ? copiedLabel : ''}
      </span>
    </Card>
  )
}
