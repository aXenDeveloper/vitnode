import { cn } from 'cn'

import { InstallCommand } from '@/site/marketing/install-command'
import {
  PACKAGE_MANAGERS,
  usePackageManager,
} from '@/site/marketing/use-package-manager'

import type { OfficialPlugin } from './content'

import { addCommand, makeCommand } from './content'

/** One segment of a small switch: the package manager, the view, the mode. */
export const segmentClass = (isActive: boolean) =>
  cn(
    'mk-hub-tab inline-flex h-8 cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0',
    isActive
      ? 'bg-background text-foreground shadow-sm'
      : 'text-muted-foreground hover:text-foreground',
  )

/** The package manager for every command on the site; picking one changes them all. */
export const ManagerSwitch = ({ className }: { className?: string }) => {
  const [manager, setManager] = usePackageManager()

  return (
    <div
      aria-label="Package manager"
      className={cn('bg-muted flex w-fit gap-0.5 rounded-xl p-1', className)}
      role="group"
    >
      {PACKAGE_MANAGERS.map((name) => (
        <button
          aria-pressed={name === manager}
          className={cn(segmentClass(name === manager), 'font-mono')}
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

/** The command that installs official plugins, for the package manager picked on the site. */
export const AddCommand = ({
  className,
  onCopy,
  plugins,
}: {
  className?: string
  onCopy?: () => void
  plugins: readonly OfficialPlugin[]
}) => {
  const [manager] = usePackageManager()

  return (
    <InstallCommand
      className={cn(COMMAND_CLASS, className)}
      command={addCommand(manager, plugins)}
      copiedLabel="Copied"
      copyLabel="Copy the install command"
      isMultiline
      onCopy={onCopy}
    />
  )
}

/** The command that creates a plugin called `name`. It is long, so on a phone it takes two lines. */
export const MakeCommand = ({
  className,
  name,
  onCopy,
}: {
  className?: string
  name: string
  onCopy?: () => void
}) => {
  const [manager] = usePackageManager()

  return (
    <InstallCommand
      className={cn(COMMAND_CLASS, className)}
      command={makeCommand(manager, name)}
      copiedLabel="Copied"
      copyLabel="Copy the command that creates the plugin"
      isMultiline
      onCopy={onCopy}
    />
  )
}
