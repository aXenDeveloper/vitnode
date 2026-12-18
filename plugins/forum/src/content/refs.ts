// Reader routes need stable identifiers without constructing the editor schemas.
export const forumRef = { id: "forum.forums" } as const;
export const topicRef = { id: "forum.topic" } as const;
export const commentRef = { id: "forum.comment" } as const;
export const FORUM_COMMENT_MAX_DEPTH = 6;
