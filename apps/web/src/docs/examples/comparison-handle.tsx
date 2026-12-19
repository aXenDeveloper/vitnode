import { ArrowsOutLineHorizontalIcon } from '@phosphor-icons/react/ssr'
import {
  Comparison,
  ComparisonHandle,
  ComparisonItem,
} from '@vitnode/core/components/ui/comparison'

import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'

export default function ComparisonCustomHandle() {
  return (
    <Comparison
      aria-label="Light and dark theme"
      className="not-prose aspect-video w-full rounded-lg border"
      defaultPosition={70}
    >
      <ComparisonItem position="left">
        <img
          alt=""
          decoding="async"
          draggable={false}
          height={433}
          loading="lazy"
          src={adminDashboardLight}
          width={800}
        />
      </ComparisonItem>
      <ComparisonItem position="right">
        <img
          alt=""
          decoding="async"
          draggable={false}
          height={433}
          loading="lazy"
          src={adminDashboardDark}
          width={800}
        />
      </ComparisonItem>
      <ComparisonHandle>
        <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-full shadow-md">
          <ArrowsOutLineHorizontalIcon
            aria-hidden
            className="size-4"
            weight="duotone"
          />
        </div>
      </ComparisonHandle>
    </Comparison>
  )
}
