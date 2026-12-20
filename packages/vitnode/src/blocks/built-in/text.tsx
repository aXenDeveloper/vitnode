import { TextTIcon } from "@phosphor-icons/react/ssr";
import { textBlockSchema } from "@vitnode/api/blocks/built-in/text";

import type { BlockComponentProps, BlockData, BlockIcon } from "../types";

import { defineBlock } from "../define";

type TextData = BlockData<typeof textBlockSchema.fields>;

const paragraphs = (body: string): string[] =>
  body
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(paragraph => paragraph !== "");

const Text = ({ data }: BlockComponentProps<TextData>) => (
  <section
    className={`flex flex-col gap-4 py-6 ${data.width === "full" ? "" : "max-w-prose"}`}
  >
    {data.heading ? (
      <h2 className="text-2xl font-semibold text-balance md:text-3xl">
        {data.heading}
      </h2>
    ) : null}

    {paragraphs(data.body).map(paragraph => (
      <p className="text-base leading-relaxed text-pretty" key={paragraph}>
        {paragraph}
      </p>
    ))}
  </section>
);

// A line-only icon: its duotone weight paints a box behind the letter. Blocks
// stay free of `react` imports, so this is a plain component, not `lineIcon`.
const TextIcon: BlockIcon = props => <TextTIcon {...props} weight="regular" />;

export const textBlock = defineBlock({
  ...textBlockSchema,
  component: Text,
  icon: TextIcon,
});
