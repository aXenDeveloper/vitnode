/** The count beside a tab label of an AdminCP screen. */
export const TabCount = ({ value }: { value: number }) => (
  <span className="bg-muted text-muted-foreground min-w-5 rounded-full px-1.5 text-center text-xs tabular-nums">
    {value}
  </span>
);
