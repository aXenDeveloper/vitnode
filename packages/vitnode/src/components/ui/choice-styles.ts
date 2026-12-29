/** Center a 44px hit area on the visible control at either pointer size. */
export const choiceHitAreaClassName =
  "after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-1/2";

/** Checkbox and radio share the same unchecked, selected and invalid states. */
export const choiceControlClassName = `peer relative flex size-4 shrink-0 cursor-pointer items-center justify-center border border-input bg-card text-card-foreground shadow-xs transition-[background-color,border-color,box-shadow,scale] duration-150 ease-fluid ${choiceHitAreaClassName} hover:not-data-disabled:data-unchecked:border-muted-foreground/60 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 motion-safe:active:not-data-disabled:scale-90 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-checked:shadow-none data-disabled:cursor-not-allowed data-disabled:opacity-50 pointer-coarse:size-5 dark:aria-invalid:ring-destructive/40`;
