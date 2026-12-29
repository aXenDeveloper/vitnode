import { Card, CardFooter, CardPanel } from "./ui/card";

/** Single-task layout shared by auth screens, confirmation alerts and stepped dialogs. */
export const ConfirmationFrame = ({
  children,
  footer,
  ref,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Measures a stepped dialog as its content changes. */
  ref?: React.Ref<HTMLDivElement>;
}) => (
  <Card render={<div ref={ref} />} variant="secondary">
    <CardPanel>
      <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-7">{children}</div>
    </CardPanel>
    {footer ? (
      <CardFooter className="block py-3 text-center text-sm">
        {footer}
      </CardFooter>
    ) : null}
  </Card>
);
