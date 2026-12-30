import {
  ImageIcon,
  LinkIcon,
  TextBIcon,
  TextItalicIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  TooltipGroup,
  TooltipGroupTrigger,
} from "@vitnode/core/components/ui/tooltip";
import { lineIcon } from "@vitnode/core/lib/line-icon";

const tools = [
  { icon: TextBIcon, label: "Bold" },
  { icon: lineIcon(TextItalicIcon), label: "Italic" },
  { icon: lineIcon(TextUnderlineIcon), label: "Underline" },
  { icon: lineIcon(LinkIcon), label: "Insert link" },
  { icon: ImageIcon, label: "Add an image from your files" },
];

export default function TooltipGroupExample() {
  return (
    <TooltipGroup>
      <div
        aria-label="Formatting"
        className="bg-card flex items-center gap-1 rounded-lg border p-1 shadow-xs"
        role="toolbar"
      >
        {tools.map(({ icon: Icon, label }) => (
          <TooltipGroupTrigger
            content={label}
            key={label}
            render={
              <Button aria-label={label} size="icon-sm" variant="ghost" />
            }
          >
            <Icon aria-hidden weight="duotone" />
          </TooltipGroupTrigger>
        ))}
      </div>
    </TooltipGroup>
  );
}
