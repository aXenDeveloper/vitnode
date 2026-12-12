import { useLocalStorage } from '@vitnode/core/hooks/use-local-storage'

export type PackageManager = 'bun' | 'npm' | 'pnpm'

export const PACKAGE_MANAGERS: readonly PackageManager[] = [
  'bun',
  'pnpm',
  'npm',
]

const DEFAULT: PackageManager = 'bun'

const isManager = (value: unknown): value is PackageManager =>
  value === 'bun' || value === 'npm' || value === 'pnpm'

/**
 * The package manager every command on the marketing pages is written for.
 * One choice for the whole site: picking it in one switch moves every other
 * switch and command, and it is remembered across pages and visits. The server
 * and the first client render use `bun`, so hydration always matches.
 */
export const usePackageManager = () => {
  const [stored, setManager] = useLocalStorage<PackageManager>(
    'vitnode-package-manager',
    DEFAULT,
  )

  return [isManager(stored) ? stored : DEFAULT, setManager] as const
}
