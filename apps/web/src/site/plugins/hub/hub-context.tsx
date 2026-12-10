import { createContext, use, useMemo, useState } from 'react'

import type { Manager } from './content'

interface Hub {
  /** How many commands were copied; Tabby cheers at each, and the sidebar gains the blog. */
  copies: number
  manager: Manager
  onCopy: () => void
  setManager: (manager: Manager) => void
}

const HubContext = createContext<Hub | null>(null)

export const useHub = () => {
  const hub = use(HubContext)

  if (!hub) throw new Error('useHub needs a HubProvider above it')

  return hub
}

/** One package manager for every command on the page, and the copy count. */
export const HubProvider = ({ children }: { children: React.ReactNode }) => {
  const [manager, setManager] = useState<Manager>('npm')
  const [copies, setCopies] = useState(0)
  const hub = useMemo(
    () => ({
      copies,
      manager,
      onCopy: () => {
        setCopies((count) => count + 1)
      },
      setManager,
    }),
    [copies, manager],
  )

  return <HubContext value={hub}>{children}</HubContext>
}
