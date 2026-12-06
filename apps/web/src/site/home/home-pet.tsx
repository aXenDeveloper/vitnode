import { Pet, type PetState } from '@vitnode/core/components/pet/pet'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'

/** How long Tabby keeps a reaction before going back to what it was doing. */
const REACTION_MS = 2400

/**
 * Tabby on the home page. It rests in `state`, which the section around it
 * drives. A click pets it (`love`) unless `onPress` gives the click another
 * job, and a new `burst.key` from the section plays `burst.state` once; a
 * reaction ends by itself. The pet is a button so the keyboard reaches it too.
 */
export const HomePet = ({
  burst,
  className,
  label,
  onPress,
  rest,
  state,
}: {
  /** A one-off reaction: raise `key` to play `state` once. */
  burst?: { key: number; state: PetState }
  /** Size it here; keep roughly 7:8, for example `h-16 w-14`. */
  className?: string
  /** The button's name, when a press does something other than petting. */
  label?: string
  /** Replaces petting: what a click or Enter does. */
  onPress?: () => void
  /**
   * A drawing of Tabby to show in place of `state` while nothing else is
   * going on, for a pose the pet component does not have. Reactions still use
   * the pet's own poses.
   */
  rest?: React.ReactNode
  /** What Tabby does when nothing else is going on. */
  state: PetState
}) => {
  const t = useTranslations('site.home.pet')
  const [reaction, setReaction] = useState<null | { state: PetState }>(null)
  const [seenBurst, setSeenBurst] = useState(burst?.key ?? 0)

  // A new burst arrives as a prop: take it over while rendering, not in an effect.
  if (burst && burst.key !== seenBurst) {
    setSeenBurst(burst.key)
    setReaction({ state: burst.state })
  }

  useEffect(() => {
    if (!reaction) return

    const timer = window.setTimeout(() => {
      setReaction(null)
    }, REACTION_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [reaction])

  const shown = reaction?.state ?? state

  return (
    <button
      aria-label={label ?? t('label')}
      className={cn('mk-pet block cursor-pointer rounded-2xl', className)}
      onClick={() => {
        if (onPress) onPress()
        else setReaction({ state: 'love' })
      }}
      type="button"
    >
      {/* Keyed by the pose, so each change of pose arrives with a small pop. */}
      <span
        className="mk-pet-pose block size-full"
        key={reaction || !rest ? shown : 'rest'}
      >
        {reaction || !rest ? <Pet className="size-full" state={shown} /> : rest}
      </span>
    </button>
  )
}
