import {
  DotsThreeOutlineIcon,
  FlagIcon,
  LinkIcon,
  PencilIcon,
  PushPinIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";

export default function DropdownMenuActionsExample() {
  return (
    <article className="not-prose bg-card flex w-full max-w-sm items-start gap-3 rounded-xl border p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-sm font-medium text-balance">
          Welcome to the community!
        </h3>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          Say hi, share what you’re building and read the rules.
        </p>
      </div>
      <DropdownMenu>
        <TooltipWithContent text="Post actions">
          <DropdownMenuTrigger
            render={
              <Button aria-label="Post actions" size="icon-sm" variant="ghost">
                <DotsThreeOutlineIcon aria-hidden weight="duotone" />
              </Button>
            }
          />
        </TooltipWithContent>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem>
            <PencilIcon aria-hidden weight="duotone" />
            Edit post
          </DropdownMenuItem>
          <DropdownMenuItem>
            <PushPinIcon aria-hidden weight="duotone" />
            Pin to top
          </DropdownMenuItem>
          <DropdownMenuItem>
            <LinkIcon aria-hidden weight="duotone" />
            Copy link
          </DropdownMenuItem>
          <DropdownMenuItem disabled>
            <FlagIcon aria-hidden weight="duotone" />
            Report post
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive">
            <TrashIcon aria-hidden weight="duotone" />
            Delete post
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </article>
  );
}
