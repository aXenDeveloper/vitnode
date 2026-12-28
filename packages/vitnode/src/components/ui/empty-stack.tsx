import { cn } from "cn";

export type EmptyIllustration = "article" | "discussion" | "list";

const Paper = ({ illustration }: {illustration: EmptyIllustration}) => (
  <svg aria-hidden className="block w-full" viewBox="0 0 176 126" fill="currentColor">
    {illustration==="article" ? (
      <g className="text-primary">
        <rect x="12" y="12" width="152" height="64" rx="7" opacity=".12"/>
        <circle cx="121" cy="33" r="10" opacity=".8"/>
        <path d="M12 68 53 30 94 66 112 51 146 76H19Q12 76 12 68" opacity=".42"/>
        <path d="M14 74 70 50 94 61 135 44 164 62V69Q164 76 157 76H19Z" opacity=".85"/>
      </g>
    ) : illustration==="discussion" ? (
      <>
        <g className="text-primary">
          <circle cx="28" cy="28" r="16" opacity=".15"/>
          <circle cx="28" cy="25" r="5" fillOpacity=".25" stroke="currentColor"/>
          <path d="M19 36Q28 24 37 36" stroke="currentColor" fill="none" strokeLinecap="round"/>
        </g>
        <rect x="52" y="19" width="64" height="6" rx="3" opacity=".35"/>
        <rect x="52" y="31" width="40" height="4" rx="2" opacity=".15"/>
        <path d="M12 96H164" stroke="currentColor" opacity=".1"/>
        <path d="M20 115 14 109C9 104 16 99 20 104 24 99 31 104 26 109Z" fillOpacity=".1" stroke="currentColor" opacity=".65"/>
        <rect x="35" y="107" width="20" height="4" rx="2" opacity=".28"/>
      </>
    ) : (
      <>
        <g className="text-primary">
          <rect x="12" y="13" width="34" height="28" rx="6" opacity=".16"/>
          <path d="M21 23H37M21 28H33M21 33H29" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        </g>
        <rect x="56" y="23" width="74" height="8" rx="4" opacity=".32"/>
        <rect x="12" y="92" width="84" height="6" rx="3" opacity=".12"/>
      </>
    )}
    <g transform={illustration==="article"?"translate(12 88)":"translate(12 56)"}>
      <rect width="152" height="6" rx="3" opacity=".25"/>
      <rect y="14" width="114" height="6" rx="3" opacity=".15"/>
    </g>
  </svg>
);

/** A decorative fan with the caller’s icon on the front card. */
export const EmptyStack=({children,illustration}:{children:React.ReactNode;illustration:EmptyIllustration})=>(
  <div aria-hidden className="relative isolate grid w-full place-items-center">
    <div className="pointer-events-none absolute -inset-x-1/2 -inset-y-1/4 -z-10 bg-[radial-gradient(circle,var(--muted-foreground)_1px,transparent_1px)] bg-size-[14px_14px] opacity-30 mask-radial-[ellipse_50%_50%_at_50%_45%] mask-radial-from-0% mask-radial-to-100%"/>
    {[-1,1,0].map(side=>(
      <div key={side} className={cn(
        "bg-card text-card-foreground ring-foreground/10 ease-fluid relative col-start-1 row-start-1 w-[52%] rounded-[7%/10%] shadow-lg ring-1 transition-transform duration-200 motion-reduce:transition-none",
        side<0?"-translate-x-[30%] -rotate-12 opacity-55 motion-safe:group-hover/empty:-translate-x-[35%] motion-safe:group-hover/empty:-rotate-15":
        side>0?"translate-x-[30%] rotate-12 opacity-55 motion-safe:group-hover/empty:translate-x-[35%] motion-safe:group-hover/empty:rotate-15":
        "z-10 -translate-y-[9%] motion-safe:group-hover/empty:-translate-y-[13%]"
      )}>
        <Paper illustration={illustration}/>
        {side===0?<span className="bg-primary text-primary-foreground border-primary-foreground/20 absolute -end-[6%] -bottom-[9%] grid aspect-square w-[28%] rotate-8 place-items-center rounded-[25%] border bg-linear-to-b from-white/15 to-black/5 shadow-md [&_svg]:size-3/5">{children}</span>:null}
      </div>
    ))}
  </div>
);
