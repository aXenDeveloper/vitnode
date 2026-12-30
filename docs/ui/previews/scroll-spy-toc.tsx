import {
  ScrollSpyToc,
  type TableOfContentsHeading,
} from "@vitnode/core/components/ui/scroll-spy-toc";
import React from "react";

const SECTIONS: (TableOfContentsHeading & { text: string[] })[] = [
  {
    id: "toc-preview-plan",
    level: 2,
    text: [
      "Pick a date at least six weeks away and book the room before you announce anything.",
      "Ask two people to help on the day. One greets guests while the other looks after the speakers.",
    ],
    title: "Plan the meetup",
  },
  {
    id: "toc-preview-venue",
    level: 3,
    text: [
      "Look for step-free access, a projector and enough sockets for laptops.",
      "Visit at the same hour as your event to check the noise and the light.",
    ],
    title: "Choose a venue",
  },
  {
    id: "toc-preview-invite",
    level: 2,
    text: [
      "Post the invitation in Events with the address, the schedule and a link to reply.",
      "Send a reminder one week before, then another on the morning of the meetup.",
    ],
    title: "Invite people",
  },
  {
    id: "toc-preview-after",
    level: 2,
    text: [
      "Share the slides and photos while people still remember the talks.",
      "Ask what to change next time. Three short questions get more answers than a long survey.",
      "Write down what the room, food and printing cost, so the next host can start with a budget.",
    ],
    title: "Follow up",
  },
];

const ScrollSpyTocPreview = () => {
  const reader = React.useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(SECTIONS[0]?.id);

  const update = () => {
    const box = reader.current;
    if (!box) return;
    const line = box.getBoundingClientRect().top + 48;
    const headings = [...box.querySelectorAll("h3, h4")];
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
    const passed = headings.filter(
      heading => heading.getBoundingClientRect().top <= line,
    );
    setActive((atEnd ? headings : passed).at(-1)?.id ?? SECTIONS[0]?.id);
  };

  const scrollTo = (event: React.MouseEvent, id: string) => {
    event.preventDefault();
    const box = reader.current;
    const heading = document.getElementById(id);
    if (!box || !heading) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    heading.focus({ preventScroll: true });
    box.scrollBy({
      behavior: reduced ? "instant" : "smooth",
      top:
        heading.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        16,
    });
  };

  return (
    <div className="not-prose @container w-full">
      <div className="grid gap-6 @md:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label="In this guide">
          <ScrollSpyToc
            activeId={active}
            headings={SECTIONS}
            onNavigate={scrollTo}
          />
        </nav>
        <div
          aria-label="Meetup guide"
          className="focus-visible:ring-ring h-72 overflow-y-auto overscroll-contain rounded-xl border p-4 outline-none focus-visible:ring-2"
          onScroll={update}
          ref={reader}
          role="region"
          tabIndex={0}
        >
          <div className="flex flex-col gap-8">
            {SECTIONS.map(section => {
              const Heading = section.level === 2 ? "h3" : "h4";

              return (
                <section className="flex flex-col gap-3" key={section.id}>
                  <Heading
                    className="font-semibold outline-none"
                    id={section.id}
                    tabIndex={-1}
                  >
                    {section.title}
                  </Heading>
                  {section.text.map(paragraph => (
                    <p
                      className="text-muted-foreground text-sm leading-relaxed"
                      key={paragraph}
                    >
                      {paragraph}
                    </p>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ScrollSpyTocPreview;
