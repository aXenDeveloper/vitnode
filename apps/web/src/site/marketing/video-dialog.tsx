import { XIcon } from '@phosphor-icons/react/ssr'
import { cn } from 'cn'
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react'

const reducedMotion = '(prefers-reduced-motion: reduce)'

const transferPlayback = (
  from: HTMLVideoElement,
  to: HTMLVideoElement | null,
) => {
  from.pause()
  if (to && from.readyState && (from.currentTime || to.currentTime)) {
    to.currentTime = from.ended ? 0 : from.currentTime
  }
}

// Match the video itself to the inline frame. The title and any footer sit
// outside that rectangle, so scaling from the dialog centre would drift.
const previewTransform = (
  dialog: HTMLDialogElement,
  preview: HTMLVideoElement,
) => {
  const video = dialog.querySelector('video')
  if (!video || window.matchMedia(reducedMotion).matches) return 'none'

  const from = preview.getBoundingClientRect()
  const to = video.getBoundingClientRect()
  if (
    !from.width ||
    !from.height ||
    !to.width ||
    !to.height ||
    from.bottom <= 0 ||
    from.top >= window.innerHeight
  )
    return 'none'

  const box = dialog.getBoundingClientRect()
  const x = from.width / to.width
  const y = from.height / to.height
  const left = from.left - box.left - (to.left - box.left) * x
  const top = from.top - box.top - (to.top - box.top) * y
  return `translate(${left}px, ${top}px) scale(${x}, ${y})`
}

export const VideoDialog = ({
  children,
  className,
  closeLabel,
  onDismiss,
  preview,
  title,
}: {
  children: ReactNode
  className?: string
  closeLabel: string
  onDismiss: () => void
  preview: RefObject<HTMLVideoElement | null>
  title: string
}) => {
  const ref = useRef<HTMLDialogElement>(null)
  const animation = useRef<Animation | null>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    const inline = preview.current
    if (!dialog || !inline) return

    transferPlayback(inline, dialog.querySelector('video'))
    dialog.showModal()
    const transform = previewTransform(dialog, inline)
    animation.current = dialog.animate(
      [
        { transform, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      {
        duration: transform === 'none' ? 150 : 280,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    )
    return () => animation.current?.cancel()
  }, [preview])

  const close = () => {
    const dialog = ref.current
    if (!dialog?.open || dialog.dataset.closing) return
    const inline = preview.current
    const video = dialog.querySelector('video')
    if (video) transferPlayback(video, inline)

    // An early Escape reverses from the current frame. Measure the resting
    // position again in case the viewport changed during playback.
    const { transform, opacity } = getComputedStyle(dialog)
    animation.current?.cancel()
    dialog.dataset.closing = 'true'
    const target = inline ? previewTransform(dialog, inline) : 'none'
    const exit = dialog.animate(
      [
        { transform, opacity },
        { transform: target, opacity: 0 },
      ],
      {
        duration: target === 'none' ? 120 : 210,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        fill: 'forwards',
      },
    )
    animation.current = exit
    exit.onfinish = () => dialog.close()
  }

  return (
    <dialog
      aria-label={title}
      className={cn(
        'mk-video-dialog bg-card text-card-foreground m-auto overflow-auto overscroll-contain rounded-2xl',
        className,
      )}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onClose={onDismiss}
      ref={ref}
    >
      <div className="bg-card text-card-foreground sticky top-0 z-10 flex items-center justify-between gap-4 px-4 py-1">
        <strong className="text-pretty">{title}</strong>
        <button
          aria-label={closeLabel}
          className="[&_svg_path[opacity]]:hidden hover:bg-muted hover:text-foreground grid size-11 shrink-0 cursor-pointer place-items-center rounded-full"
          onClick={close}
          type="button"
        >
          <XIcon aria-hidden size={20} weight="duotone" />
        </button>
      </div>
      {children}
    </dialog>
  )
}
