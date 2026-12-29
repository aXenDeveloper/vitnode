// The tint lets the surrounding surface show through in dark mode.
// Keep focus separate from the shadow so the field stays the same size.
const fieldSurface =
  "bg-card text-card-foreground dark:bg-input/30 border-input ease-fluid min-w-0 scroll-mt-24 scroll-mb-[calc(--spacing(24)+var(--mobile-nav-offset,0px)+env(safe-area-inset-bottom))] rounded-md border shadow-xs transition-[background-color] duration-150 motion-reduce:transition-none";

/** Styles for a field where the interactive element owns its border. */
export const fieldControlClassName = `${fieldSurface} focus-visible:border-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-invalid:border-destructive aria-invalid:bg-destructive-soft aria-invalid:outline-destructive disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none disabled:opacity-60`;

/** Editable fields strengthen their edge without leaving a gap. */
export const textFieldControlClassName = `${fieldControlClassName} focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-offset-0`;

/** Focus follows the editing surface. Nested buttons keep their own outline. */
export const fieldGroupClassName = `${fieldSurface} outline-offset-0 outline-ring has-[:is(input,textarea,[data-slot=input-group-control]):focus-visible:not([aria-invalid=true])]:border-ring has-[:is(input,textarea,[data-slot=input-group-control]):focus-visible]:outline-1 has-aria-invalid:border-destructive has-aria-invalid:bg-destructive-soft has-aria-invalid:outline-destructive has-[:is(input,textarea):disabled]:bg-muted has-[:is(input,textarea):disabled]:text-muted-foreground has-[:is(input,textarea):disabled]:opacity-60 has-[:is(input,textarea):disabled]:shadow-none`;

/** Text metrics shared by standalone and embedded inputs. */
const fieldTextClassName =
  "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground min-w-0 w-full px-2.5 text-base disabled:cursor-not-allowed pointer-fine:text-sm";

/** The input and its file selector use the same height with or without addons. */
export const inputTextClassName = `${fieldTextClassName} h-9 py-1 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground`;

/** Keep autoresizing and line height consistent inside and outside groups. */
export const textareaTextClassName = `${fieldTextClassName} field-sizing-content flex min-h-16 py-2 leading-relaxed`;
