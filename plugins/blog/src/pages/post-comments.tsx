import { RichTextContent } from "@vitnode/core/components/rich-text";
import {
  AutoTranslateNote,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import { ContentComments } from "@vitnode/core/tanstack/comments";

import { blogCommentRef } from "@/content/refs";

import type { PostComment } from "./post-comments-data";

import { usePostComments } from "./post-comments-data";

const TranslatedCommentBody = ({ comment }: { comment: PostComment }) => {
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: blogCommentRef.id,
    fields: { body: comment.body },
    id: comment.id,
  });

  return (
    <div className="flex flex-col gap-1" ref={elementRef}>
      <RichTextContent
        className="text-foreground text-base leading-relaxed text-pretty"
        content={translation.values.body}
      />
      <AutoTranslateNote className="text-xs" translation={translation} />
    </div>
  );
};

export const PostComments = ({
  articleAuthorIds,
  articleHref,
  articleId,
  articleTitle,
  canComment = true,
}: {
  articleAuthorIds: readonly number[];
  articleHref: string;
  articleId: number;
  articleTitle: string;
  /** Whether the article's categories let this reader comment. */
  canComment?: boolean;
}) => {
  const comments = usePostComments(articleId, canComment);

  return (
    <ContentComments
      anchorKey={comment => comment.slug}
      authorIds={articleAuthorIds}
      cardVariant="default"
      comments={comments}
      permalink={anchorId => `${articleHref}#${anchorId}`}
      render={{ body: comment => <TranslatedCommentBody comment={comment} /> }}
      shareTitle={articleTitle}
    />
  );
};
