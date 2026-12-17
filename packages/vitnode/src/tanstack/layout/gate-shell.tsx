import { AuthCard, AuthFrame } from "@/views/auth/auth-card";

/** A standalone account step with the site wordmark and a way out in the footer. */
export const GateShell = ({
  action,
  children,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <AuthFrame standalone>
    <AuthCard footer={action} form={children} />
  </AuthFrame>
);
