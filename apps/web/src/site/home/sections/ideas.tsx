import { CalendarDays, MessageSquareText, Newspaper, Store } from 'lucide-react'

export const PluginTiles = () => (
  <div aria-hidden className="vn-tiles">
    {[Newspaper, MessageSquareText, null, CalendarDays, Store].map(
      (Icon, index) => (
        <span
          className="vn-tile"
          key={Icon?.displayName ?? 'vitnode'}
          style={{ animationDelay: `${Math.abs(index - 2) * 85}ms` }}
        >
          {Icon ? (
            <Icon strokeWidth={1.6} />
          ) : (
            <img alt="" height="80" src="/logo_vitnode_icon.svg" width="80" />
          )}
        </span>
      ),
    )}
  </div>
)
