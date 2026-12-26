import { lazyDrawer } from "@vitnode/core/components/lazy-drawer";
import { Button } from "@vitnode/core/components/ui/button";
import { useRef, useState } from "react";

const { Drawer, prepare } = lazyDrawer(
  async () => (await import("./editor-drawer")).EditorDrawer,
);

export const Editor = ({
  title,
  subtitle,
  icon,
  children,
  primary = false,
}: {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  primary?: boolean;
}) => {
  const [open, setOpen] = useState<boolean | null>(null);
  const finalFocus = useRef<HTMLElement>(null);

  return (
    <>
      <Button
        aria-expanded={open === true}
        aria-haspopup="dialog"
        className="h-auto min-h-10 max-w-full whitespace-normal"
        onClick={event => {
          finalFocus.current = event.currentTarget;
          setOpen(true);
        }}
        onFocus={prepare}
        onPointerDown={prepare}
        variant={primary ? "default" : "outline"}
      >
        {icon}
        {title}
      </Button>
      {open !== null && (
        <Drawer
          finalFocus={finalFocus}
          onOpenChange={setOpen}
          open={open}
          subtitle={subtitle}
          title={title}
        >
          {children(() => setOpen(false))}
        </Drawer>
      )}
    </>
  );
};
