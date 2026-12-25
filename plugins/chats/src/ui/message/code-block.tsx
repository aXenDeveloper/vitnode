import { CodeBlock } from "@vitnode/core/components/ui/code-block";

/** A chunk of its own: the highlighter loads with the first code block on screen. */
const MessageCodeBlock = ({
  code,
  language,
}: {
  code: string;
  language?: string;
}) => (
  <CodeBlock
    className="my-1 w-full text-start"
    code={code}
    language={language}
    maxHeight="20rem"
    showLineNumbers={false}
  />
);

export default MessageCodeBlock;
