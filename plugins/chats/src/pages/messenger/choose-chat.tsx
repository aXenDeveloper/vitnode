import { ChatCircleTextIcon, HandWavingIcon } from "@phosphor-icons/react/ssr";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { useTranslations } from "use-intl";

/** Beside a list with nothing open. Phones show the list alone. */
export const ChooseChat = ({ kind }: { kind: "none_requests" | "none" }) => {
  const t = useTranslations("@vitnode/chats.pages");
  const Icon = kind === "none" ? ChatCircleTextIcon : HandWavingIcon;

  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t(`${kind}.title`)}</EmptyTitle>
        <EmptyDescription>{t(`${kind}.desc`)}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
};
