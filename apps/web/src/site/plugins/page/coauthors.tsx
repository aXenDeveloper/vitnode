import { cn } from 'cn'

import { useLoopStep } from '@/site/home/illustrations/bento/use-loop-step'

/** Piotr stays in a field for this long, then moves to the other one. */
const DURATIONS = [2800, 2800] as const

/** Where a field's text starts on the article editor card, in percent of it. */
const TEXT_LEFT = '3.6%'
const CARET_HEIGHT = '6.5%'
const TITLE_TOP = '13.4%'
const CONTENT_TOP = '80%'
/** From the content field up to the friendly URL field, in percent of the card. */
const TO_URL = '-43%'

/** The name sits beside the caret, so it never covers a field's label. */
const FLAG =
  'absolute top-0 left-full flex h-4 items-center rounded-md rounded-tl-none px-1.5 text-xs leading-none font-semibold whitespace-nowrap'

const Caret = ({
  className,
  flag,
  name,
  top,
}: {
  className: string
  flag: string
  name: string
  top: string
}) => (
  <span
    className={cn('absolute w-0.5', className)}
    style={{ height: CARET_HEIGHT, left: TEXT_LEFT, top }}
  >
    <span className={cn(FLAG, flag)}>{name}</span>
  </span>
)

/**
 * Two co-authors in the article editor at once, drawn over the editor card
 * the way live editing marks them: Ewa's caret in the title, Piotr's moving
 * between the content and the friendly URL. It moves only near the viewport
 * and stands still for reduced motion.
 */
export const CoAuthors = () => {
  const { ref, step } = useLoopStep(DURATIONS)

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 select-none"
      ref={ref}
    >
      <Caret
        className="bg-primary"
        flag="bg-primary text-primary-foreground"
        name="Ewa"
        top={TITLE_TOP}
      />
      <span
        className="mk-plugin-glide absolute inset-0"
        style={{ translate: step === 0 ? undefined : `0 ${TO_URL}` }}
      >
        <Caret
          className="bg-amber-500"
          flag="bg-amber-400 text-amber-950"
          name="Piotr"
          top={CONTENT_TOP}
        />
      </span>
    </div>
  )
}
