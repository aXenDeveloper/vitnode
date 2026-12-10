import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { ContentFollowButton } from "@vitnode/core/tanstack/follow";

import { topicContentType } from "@/content/topic";
import { manifest } from "@/manifest.gen";

/** Follow the topic: hear about new comments and replies in it. */
export const TopicFollowButton = ({
  className,
  topicId,
}: {
  className?: string;
  topicId: number;
}) => (
  <ContentFollowButton
    className={className}
    contentTypeId={topicContentType.id}
    followers={async ({ cursor }) =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "get",
        path: "/{id}/followers",
        args: { params: { id: topicId }, query: { cursor } },
      })
    }
    id={topicId}
    read={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "get",
        path: "/{id}/follow",
        args: { params: { id: topicId } },
      })
    }
    save={async body =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "put",
        path: "/{id}/follow",
        args: { params: { id: topicId }, body },
      })
    }
    unfollow={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/topics",
        method: "delete",
        path: "/{id}/follow",
        args: { params: { id: topicId } },
      })
    }
  />
);
