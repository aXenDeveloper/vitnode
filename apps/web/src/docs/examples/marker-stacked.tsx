import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from '@vitnode/core/components/ui/marker'
import { BookOpenTextIcon as BookOpenCheck } from '@vitnode/core/icons/book-open-text'

export default function MarkerStackedExample() {
  return (
    <Marker className="not-prose flex-col" tone="success">
      <MarkerIcon>
        <BookOpenCheck />
      </MarkerIcon>
      <MarkerContent>Search index rebuilt</MarkerContent>
    </Marker>
  )
}
