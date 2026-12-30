import { CheckIcon } from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormTagInput } from "@vitnode/core/components/form/fields/tag-input";
import { toast } from "sonner";
import { z } from "zod";

const topic = z.string().min(2).max(24);
const formSchema = z.object({
  topics: z
    .array(topic)
    .min(1, "Add at least 1 topic.")
    .max(5)
    .default(["design", "accessibility"]),
});

export default function TagInputExample() {
  return (
    <AutoForm
      className="w-full max-w-md"
      disableBeforeUnload
      fields={[
        {
          id: "topics",
          component: props => (
            <AutoFormTagInput
              {...props}
              description="Press Enter after each topic or paste a list separated by commas."
              label="Topics"
              normalize={text => text.trim().toLowerCase()}
              validate={text =>
                topic.safeParse(text).success ||
                "Use 2 to 24 characters per topic."
              }
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={({ topics }) => {
        toast.success("Topics selected", { description: topics.join(", ") });
      }}
      submitButtonProps={{
        children: (
          <>
            <CheckIcon aria-hidden />
            Apply topics
          </>
        ),
      }}
    />
  );
}
