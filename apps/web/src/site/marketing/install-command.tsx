import { CheckIcon, CopyIcon, WarningIcon } from '@phosphor-icons/react/ssr'
import { Card } from '@vitnode/core/components/ui/card'
import { cn } from 'cn'
import { useEffect, useRef, useState } from 'react'

import type { PackageManager } from './use-package-manager'

/** The command that creates a VitNode app, for each package manager. */
export const CREATE_APP_COMMANDS = {
  bun: 'bun create vitnode-app@canary',
  npm: 'npx create-vitnode-app@canary',
  pnpm: 'pnpm create vitnode-app@canary',
} satisfies Record<PackageManager, string>

const COPIED_MS = 1500

export const InstallCommand = ({
  className,
  command,
  copiedLabel,
  copyLabel,
  failedLabel,
  isMultiline = false,
  onCopy,
}: {
  className?: string
  /** The text shown and copied. */
  command: string
  copiedLabel: string
  copyLabel: string
  /** Shown when the browser blocks the copy; the command is then selected. */
  failedLabel: string
  /** Lets a long text wrap onto more lines on a narrow screen. */
  isMultiline?: boolean
  /** Runs after the text has reached the clipboard. */
  onCopy?: () => void
}) => {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const code = useRef<HTMLElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const isCopied = result === 'copied'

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
      if (code.current) getSelection()?.selectAllChildren(code.current)
      setResult('failed')

      return
    }

    setResult('copied')
    onCopy?.()
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setResult(null)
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
        $
      </span>
      <code
        className={cn(
          'min-w-0 flex-1',
          isMultiline ? 'text-sm leading-relaxed wrap-anywhere' : 'truncate',
        )}
        ref={code}
      >
        {command}
      </code>
      <button
        aria-label={isCopied ? copiedLabel : copyLabel}
        className="mk-press text-muted-foreground hover:text-foreground hover:bg-muted relative flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors before:absolute before:-inset-1"
        onClick={() => void handleCopy()}
        title={result === 'failed' ? failedLabel : undefined}
        type="button"
      >
        {isCopied ? (
          <CheckIcon aria-hidden className="text-primary size-4" />
        ) : result === 'failed' ? (
          <WarningIcon aria-hidden className="size-4" weight="duotone" />
        ) : (
          <CopyIcon aria-hidden className="size-4" weight="duotone" />
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {isCopied ? copiedLabel : result === 'failed' ? failedLabel : ''}
      </span>
    </Card>
  )
}
