import { RichTextContent } from "@vitnode/core/components/rich-text/rich-text-content";
import { readContainerDocument } from "@vitnode/core/content/container-document";

export const ForumIntroduction = ({
  description,
  richDescription,
}: {
  description: null | string;
  richDescription?: null | string;
}) => {
  const content = readContainerDocument(richDescription);
  if (content)
    return (
      <RichTextContent
        className="min-w-0 text-sm leading-relaxed wrap-anywhere"
        content={content}
        zoomImages={false}
      />
    );
  return description ? (
    <p className="text-muted-foreground leading-relaxed text-pretty">
      {description}
    </p>
  ) : null;
};
