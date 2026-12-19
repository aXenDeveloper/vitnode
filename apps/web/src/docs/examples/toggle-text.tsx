import { BookmarkIcon, EyeSlashIcon } from '@phosphor-icons/react/ssr'
import { Toggle } from '@vitnode/core/components/ui/toggle'

export default function ToggleText() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Toggle size="sm" variant="outline">
        <BookmarkIcon aria-hidden data-icon="inline-start" weight="duotone" />
        Bookmark
      </Toggle>
      <Toggle defaultPressed size="sm" variant="outline">
        <EyeSlashIcon aria-hidden data-icon="inline-start" weight="duotone" />
        Hide spoilers
      </Toggle>
    </div>
  )
}
