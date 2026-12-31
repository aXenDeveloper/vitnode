import { TextTIcon } from "@phosphor-icons/react/ssr";
import { textBlockSchema } from "@vitnode/api/blocks/built-in/text";

import type { BlockComponentProps, BlockData, BlockIcon } from "../types";

import { defineBlock } from "../define";
import { widgetFrame, widgetPanel } from "./styles";

type TextData = BlockData<typeof textBlockSchema.fields>;

const paragraphs = (body: string): string[] =>
  body
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(paragraph => paragraph !== "");

const Text = ({ data }: BlockComponentProps<TextData>) => (
  <section
    className={`${widgetFrame} ${data.width === "full" ? "" : "max-w-prose"}`}
  >
    {data.heading ? (
      <h2 className="px-3 py-2 text-sm font-semibold text-balance">
        {data.heading}
      </h2>
    ) : null}

    <div className={`${widgetPanel} flex flex-col gap-3`}>
      {paragraphs(data.body).map((paragraph, index) => (
        // react-doctor-disable-next-line react-doctor/no-array-index-as-key
        <p
          className="text-sm leading-relaxed text-pretty @xl:text-base"
          // oxlint-disable-next-line react/no-array-index-key -- two paragraphs can have the same text
          key={index}
        >
          {paragraph}
        </p>
      ))}
    </div>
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
