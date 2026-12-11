import { useSyncExternalStore } from 'react'

export type PackageManager = 'bun' | 'npm' | 'pnpm'

export const PACKAGE_MANAGERS: readonly PackageManager[] = [
  'bun',
  'pnpm',
  'npm',
]

const STORAGE_KEY = 'vitnode-package-manager'
const DEFAULT: PackageManager = 'bun'

const listeners = new Set<() => void>()

const isManager = (value: null | string): value is PackageManager =>
  value === 'bun' || value === 'npm' || value === 'pnpm'

const read = (): PackageManager => {
  try {
    const value = localStorage.getItem(STORAGE_KEY)

    return isManager(value) ? value : DEFAULT
  } catch {
    return DEFAULT
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  // Another tab picking a manager moves this one too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener()
  }
  window.addEventListener('storage', onStorage)

  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

const setPackageManager = (manager: PackageManager) => {
  try {
    localStorage.setItem(STORAGE_KEY, manager)
  } catch {
    // Storage can be off (private mode); the choice then lasts until reload.
    fallback = manager
  }
  for (const listener of listeners) listener()
}

let fallback: null | PackageManager = null

/**
 * The package manager every command on the marketing pages is written for.
 * One choice for the whole site: picking it in one switch moves every other
 * switch and command, and it is remembered across pages and visits. The server
 * and the first client render use `bun`, so hydration always matches.
 */
export const usePackageManager = () => {
  const manager = useSyncExternalStore(
    subscribe,
    () => fallback ?? read(),
    () => DEFAULT,
  )

  return [manager, setPackageManager] as const
}
