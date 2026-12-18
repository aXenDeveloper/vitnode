import { CheckIcon, CopyIcon } from '@phosphor-icons/react/ssr'
import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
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
        {command}
      </code>
      <button
        aria-label={isCopied ? copiedLabel : copyLabel}
        className="mk-press text-muted-foreground hover:text-foreground hover:bg-muted relative flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors before:absolute before:-inset-1"
        onClick={() => void handleCopy()}
        type="button"
      >
        {isCopied ? (
          <CheckIcon
            aria-hidden
            className="text-primary size-4"
            weight="duotone"
          />
        ) : (
          <CopyIcon aria-hidden className="size-4" weight="duotone" />
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {isCopied ? copiedLabel : ''}
      </span>
    </Card>
  )
}
