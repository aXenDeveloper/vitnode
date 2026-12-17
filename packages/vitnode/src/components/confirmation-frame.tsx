import { Frame, FrameFooter, FramePanel } from "./ui/frame";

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
  <Frame render={<div ref={ref} />}>
    <FramePanel>
      <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-7">{children}</div>
    </FramePanel>
    {footer ? (
      <FrameFooter className="py-3 text-center">{footer}</FrameFooter>
    ) : null}
  </Frame>
);
