import { createContext, use, useMemo, useState } from 'react'

interface Hub {
  /** How many prompts and commands were copied in the studio; Tabby cheers at each. */
  copies: number
  onCopy: () => void
}

const HubContext = createContext<Hub | null>(null)

export const useHub = () => {
  const hub = use(HubContext)

  if (!hub) throw new Error('useHub needs a HubProvider above it')

  return hub
}

/**
 * The copy count of the page. The package manager is not here: it is shared
 * by the whole site through `usePackageManager`.
 */
export const HubProvider = ({ children }: { children: React.ReactNode }) => {
  const [copies, setCopies] = useState(0)
  const hub = useMemo(
    () => ({
      copies,
      onCopy: () => {
        setCopies((count) => count + 1)
      },
    }),
    [copies],
  )

  return <HubContext value={hub}>{children}</HubContext>
}
