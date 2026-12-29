import { Text } from "@vitnode/api/emails/components";
import DefaultTemplateEmail, {
  type DefaultTemplateEmailProps,
} from "@vitnode/api/emails/default-template";

TestTemplateEmail.PreviewProps =
  DefaultTemplateEmail.PreviewProps satisfies DefaultTemplateEmailProps;

export default function TestTemplateEmail({
  user,
  ...props
}: DefaultTemplateEmailProps) {
  if (!user) return null;

  return (
    <DefaultTemplateEmail {...props}>
      <Text>This message is for {user.name}</Text>
    </DefaultTemplateEmail>
  );
}
