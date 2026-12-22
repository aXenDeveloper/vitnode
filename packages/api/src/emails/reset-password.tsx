import DefaultTemplateEmail, {
  type DefaultTemplateEmailProps,
} from "./default-template";
import { ActionLinkEmail } from "./ui/action-link-email";

interface ResetPasswordEmailTemplateProps extends DefaultTemplateEmailProps {
  expiryDate: Date;
  resetUrl: string;
  userIpAddress?: string;
}

ResetPasswordEmailTemplate.PreviewProps = {
  ...DefaultTemplateEmail.PreviewProps,
  resetUrl: "https://example.com/reset-password?token=abc123",
  expiryDate: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes from now
  userIpAddress: "192.168.1.1",
  user: {
    id: 1,
    name: "John Doe",
    email: "john@example.com",
    language: "en",
    nameCode: "john-doe",
  },
  i18n: {
    ...DefaultTemplateEmail.PreviewProps.i18n,
    messages: {
      core: {
        auth: {
          reset_password: {
            email: {
              subject: "Reset your password",
              greeting: "Hello, {name}",
              intro:
                "We received a request to reset the password for your account.",
              button: "Reset password",
              instructions:
                "Use the button above to choose a new password. For your security, the link works for 30 minutes.",
              no_action:
                "If you didn’t ask for a password reset, ignore this email. Your password stays the same.",
              security_note: "This request came from IP address {ip}.",
              help: "Button not working? Copy this link into your browser:",
              expire_time: "This link expires on {date}.",
            },
          },
        },
      },
    },
  },
} satisfies ResetPasswordEmailTemplateProps;

export default function ResetPasswordEmailTemplate({
  resetUrl,
  ...props
}: ResetPasswordEmailTemplateProps) {
  return (
    <ActionLinkEmail
      {...props}
      actionUrl={resetUrl}
      namespace="core.auth.reset_password.email"
    />
  );
}
