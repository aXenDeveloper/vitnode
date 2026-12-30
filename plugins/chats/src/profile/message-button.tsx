import type { ProfileExtensionProps } from "@vitnode/core/lib/plugin";

import { useQuery } from "@tanstack/react-query";

import { contactStateQueryOptions } from "@/client/queries";
import { StartConversation } from "@/start-conversation";

/**
 * Writes to the member whose profile is open. Most profiles are read by people
 * who may not write to them, so nothing holds its place before the answer.
 */
const ProfileMessageButton = ({
  isOwner,
  user,
  viewerId,
}: ProfileExtensionProps) => {
  const isOther = viewerId !== null && !isOwner;
  const { data } = useQuery({
    ...contactStateQueryOptions(viewerId ?? 0, user.id),
    enabled: isOther,
  });
  if (!isOther || !data) return null;

  return (
    <StartConversation
      recipientId={user.id}
      recipientName={user.name}
      size="sm"
      variant="outline"
    />
  );
};

export default ProfileMessageButton;
