import { EnvelopeIcon, LockIcon } from "@phosphor-icons/react/ssr";

import { AutoFormInput } from "@/components/form/fields/input";
import { InputGroupAddon } from "@/components/ui/input-group";

type AuthInputProps = React.ComponentProps<typeof AutoFormInput>;

export const EmailInput = (props: AuthInputProps) => (
  <AutoFormInput
    autoCapitalize="none"
    autoComplete="email"
    autoCorrect="off"
    inputMode="email"
    spellCheck={false}
    type="email"
    {...props}
  >
    <InputGroupAddon>
      <EnvelopeIcon aria-hidden weight="duotone" />
    </InputGroupAddon>
  </AutoFormInput>
);

export const CurrentPasswordInput = (props: AuthInputProps) => (
  <AutoFormInput autoComplete="current-password" type="password" {...props}>
    <InputGroupAddon>
      <LockIcon aria-hidden weight="duotone" />
    </InputGroupAddon>
  </AutoFormInput>
);
