import {
  ScrollSpyToc,
  type TableOfContentsHeading,
} from "@vitnode/core/components/ui/scroll-spy-toc";
import React from "react";

const RULES: (TableOfContentsHeading & { text: string })[] = [
  {
    id: "toc-range-kind",
    level: 2,
    text: "Disagree with the idea and leave the person out of it.",
    title: "Be kind",
  },
  {
    id: "toc-range-topic",
    level: 2,
    text: "Start a new topic when the conversation moves somewhere else.",
    title: "Stay on topic",
  },
  {
    id: "toc-range-search",
    level: 3,
    text: "Someone may have answered your question last week.",
    title: "Search first",
  },
  {
    id: "toc-range-private",
    level: 2,
    text: "Never post an address, a phone number or a private message.",
    title: "Protect privacy",
  },
  {
    id: "toc-range-ads",
    level: 2,
    text: "Share your own project once, in the Showcase forum.",
    title: "Limit promotion",
  },
  {
    id: "toc-range-report",
    level: 2,
    text: "Use Report on the post. Moderators read every report.",
    title: "Report problems",
  },
];

const ScrollSpyTocRangePreview = () => {
  const reader = React.useRef<HTMLDivElement>(null);
  const [[from, to], setRange] = React.useState([0, 1]);

  React.useEffect(() => {
    const box = reader.current;
    if (!box) return;
    const update = () => {
      const view = box.getBoundingClientRect();
      const visible = [...box.querySelectorAll("section")].flatMap(
        (section, index) => {
          const { bottom, top } = section.getBoundingClientRect();
          return bottom > view.top + 24 && top < view.bottom - 24
            ? [index]
            : [];
        },
      );
      setRange([visible[0] ?? 0, visible.at(-1) ?? 0]);
    };
    const observer = new ResizeObserver(update);
    observer.observe(box);
    box.addEventListener("scroll", update, { passive: true });

    return () => {
      observer.disconnect();
      box.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <div className="not-prose @container w-full">
      <div className="grid gap-6 @md:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label="In these rules">
          <ScrollSpyToc
            activeId={RULES[from ?? 0]?.id}
            headings={RULES}
            lastActiveId={RULES[to ?? 0]?.id}
            onNavigate={(event, id) => {
              event.preventDefault();
              const box = reader.current;
              const heading = document.getElementById(id);
              if (!box || !heading) return;
              heading.focus({ preventScroll: true });
              box.scrollBy({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                  .matches
                  ? "instant"
                  : "smooth",
                top:
                  heading.getBoundingClientRect().top -
                  box.getBoundingClientRect().top -
                  16,
              });
            }}
          />
        </nav>
        <div
          aria-label="Community rules"
          className="focus-visible:ring-ring h-56 overflow-y-auto overscroll-contain rounded-xl border p-4 outline-none focus-visible:ring-2"
          ref={reader}
          role="region"
          tabIndex={0}
        >
          <div className="flex flex-col gap-6">
            {RULES.map(rule => {
              const Heading = rule.level === 2 ? "h3" : "h4";

              return (
                <section className="flex flex-col gap-1" key={rule.id}>
                  <Heading
                    className="font-semibold outline-none"
                    id={rule.id}
                    tabIndex={-1}
                  >
                    {rule.title}
                  </Heading>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {rule.text}
                  </p>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ScrollSpyTocRangePreview;
