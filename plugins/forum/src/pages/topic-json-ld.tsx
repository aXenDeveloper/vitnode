import type { TopicPageData } from "./topic-data";

const absoluteUrl = (path: string, base: string): string => {
  try {
    return new URL(path, base).href;
  } catch {
    return path;
  }
};

/**
 * The author as schema.org sees them. A guest is a name without a `url`: they
 * have no profile here. Anyone else without an account is left out.
 */
const authorOf = (
  {
    author,
    authorAttribution,
  }: Pick<
    Extract<TopicPageData, { accessRequired: false }>["topic"],
    "author" | "authorAttribution"
  >,
  canonicalUrl: string,
) => {
  if (author) {
    return {
      "@type": "Person",
      name: author.name,
      url: absoluteUrl(
        `/users/${encodeURIComponent(author.nameCode)}`,
        canonicalUrl,
      ),
    };
  }

  return authorAttribution?.type === "guest"
    ? { "@type": "Person", name: authorAttribution.name }
    : undefined;
};

/** The topic as a schema.org `DiscussionForumPosting`, for search engines. */
export const TopicJsonLd = ({
  data: { canonicalUrl, commentCount, description, locale, topic },
}: {
  data: Extract<TopicPageData, { accessRequired: false }>;
}) => {
  const json = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    // `JSON.stringify` leaves an undefined author out.
    author: authorOf(topic, canonicalUrl),
    commentCount,
    dateModified: topic.updatedAt,
    datePublished: topic.publishedAt ?? topic.createdAt,
    headline: topic.title,
    inLanguage: locale,
    interactionStatistic: {
      "@type": "InteractionCounter",
      interactionType: "https://schema.org/CommentAction",
      userInteractionCount: commentCount,
    },
    mainEntityOfPage: canonicalUrl,
    text: description,
    url: canonicalUrl,
  };

  // `<` is escaped so the JSON cannot close the script tag.
  const html = JSON.stringify(json).replaceAll("<", "\\u003c");

  return (
    <script
      // oxlint-disable-next-line react/no-danger -- JSON-LD has to be raw JSON
      dangerouslySetInnerHTML={{ __html: html }}
      type="application/ld+json"
    />
  );
};
