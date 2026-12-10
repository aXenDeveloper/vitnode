import { cn } from 'cn'

import { InstallCommand } from '@/site/marketing/install-command'
import { TextLink } from '@/site/marketing/shared'

import { ADD_COMMAND, MAKE_COMMAND, MANAGERS } from './content'
import { useHub } from './hub-context'

/** The package manager for every command on the page; picking one changes them all. */
const ManagerSwitch = () => {
  const { manager, setManager } = useHub()

  return (
    <div
      aria-label="Package manager"
      className="bg-muted flex w-fit gap-0.5 rounded-xl p-1"
      role="group"
    >
      {MANAGERS.map((name) => (
        <button
          aria-pressed={name === manager}
          className={cn(
            'mk-hub-tab h-8 cursor-pointer touch-manipulation rounded-lg px-3 font-mono text-sm pointer-coarse:h-11 pointer-coarse:px-4',
            name === manager
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
          key={name}
          onClick={() => {
            setManager(name)
          }}
          type="button"
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/** On a phone the card keeps room for two lines, so a longer command never changes its height. */
const COMMAND_CLASS =
  'min-h-16 w-full sm:min-h-11 [&_code]:text-xs sm:[&_code]:text-sm'

/** The command that adds a plugin, with the choice of package manager and the way to the guide. */
export const AddCommand = ({ className }: { className?: string }) => {
  const { manager, onCopy } = useHub()

  return (
    <div className={cn('flex w-full max-w-md flex-col gap-3', className)}>
      <ManagerSwitch />
      <InstallCommand
        className={COMMAND_CLASS}
        command={ADD_COMMAND[manager]}
        copiedLabel="Copied"
        copyLabel="Copy the command that adds the blog plugin"
        isMultiline
        onCopy={onCopy}
      />
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm leading-relaxed">
        <span>
          The blog&rsquo;s command, as the example. Its guide has four steps,
          and this is the first.
        </span>
        <TextLink
          className="text-sm"
          params={{ _splat: 'guides/blog' }}
          to="/docs/$"
        >
          Blog setup guide
        </TextLink>
      </p>
    </div>
  )
}

/** The command that creates a plugin. It is long, so on a phone it takes two lines. */
export const MakeCommand = ({ className }: { className?: string }) => {
  const { manager, onCopy } = useHub()

  return (
    <div className={cn('flex w-full max-w-xl flex-col gap-3', className)}>
      <ManagerSwitch />
      <InstallCommand
        className={COMMAND_CLASS}
        command={MAKE_COMMAND[manager]}
        copiedLabel="Copied"
        copyLabel="Copy the command that creates a plugin"
        isMultiline
        onCopy={onCopy}
      />
    </div>
  )
}
