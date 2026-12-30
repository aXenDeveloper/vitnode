import { BookOpenTextIcon as BookOpenCheck } from "@phosphor-icons/react/ssr";
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from "@vitnode/core/components/ui/marker";

export default function MarkerStackedExample() {
  return (
    <Marker className="not-prose flex-col" tone="success">
      <MarkerIcon>
        <BookOpenCheck aria-hidden weight="duotone" />
      </MarkerIcon>
      <MarkerContent>Search index rebuilt</MarkerContent>
    </Marker>
  );
}
