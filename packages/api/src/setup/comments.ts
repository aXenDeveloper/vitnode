/** A comment on the site, as far as finding it again needs. */
export interface SiteComment {
  authorId: null | number;
  id: number;
  parentId: null | number;
  text: string;
}

/** Comments compare by their words: storing one changes its whitespace. */
export const commentText = (text: string): string =>
  text.replace(/\s+/g, " ").trim();

/**
 * Takes the comment with this author, parent and words out of `left`, so the
 * same words written twice match two comments.
 */
export const takeComment = (
  left: SiteComment[],
  wanted: Omit<SiteComment, "id">,
): number | undefined => {
  const at = left.findIndex(
    comment =>
      comment.authorId === wanted.authorId &&
      comment.parentId === wanted.parentId &&
      comment.text === commentText(wanted.text),
  );

  return at === -1 ? undefined : left.splice(at, 1)[0]?.id;
};
