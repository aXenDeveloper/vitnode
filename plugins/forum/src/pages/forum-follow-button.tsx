import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { ContentFollowButton } from "@vitnode/core/tanstack/follow";

import { forumRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

/**
 * Follow a forum: hear about new topics started in it (not in its
 * subforums), with the delivery the member picks.
 */
export const ForumFollowButton = ({ forumId }: { forumId: number }) => (
  <ContentFollowButton
    contentTypeId={forumRef.id}
    followers={async ({ cursor }) =>
      await fetcher({
        plugin: manifest.id,
        module: "content/forums",
        method: "get",
        path: "/{id}/followers",
        args: { params: { id: forumId }, query: { cursor } },
      })
    }
    id={forumId}
    read={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/forums",
        method: "get",
        path: "/{id}/follow",
        args: { params: { id: forumId } },
      })
    }
    save={async body =>
      await fetcher({
        plugin: manifest.id,
        module: "content/forums",
        method: "put",
        path: "/{id}/follow",
        args: { params: { id: forumId }, body },
      })
    }
    unfollow={async () =>
      await fetcher({
        plugin: manifest.id,
        module: "content/forums",
        method: "delete",
        path: "/{id}/follow",
        args: { params: { id: forumId } },
      })
    }
  />
);
