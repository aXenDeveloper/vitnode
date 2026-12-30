import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormSlider } from "@vitnode/core/components/form/fields/slider";
import { toast } from "sonner";
import { z } from "zod";

const formSchema = z.object({
  volume: z.number().min(0).max(100).default(40),
  price: z.array(z.number().min(0).max(500)).length(2).default([50, 250]),
});

export default function SliderAutoFormExample() {
  return (
    <AutoForm
      className="w-full max-w-sm"
      fields={[
        {
          id: "volume",
          component: props => (
            <AutoFormSlider
              {...props}
              description="How loud notification sounds play."
              label="Volume"
            />
          ),
        },
        {
          id: "price",
          component: props => (
            <AutoFormSlider
              {...props}
              format={{
                currency: "USD",
                maximumFractionDigits: 0,
                style: "currency",
              }}
              label="Price range"
              max={500}
              minStepsBetweenValues={10}
              step={5}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={values => {
        toast.success("Filters saved", {
          description: `Volume ${values.volume}, $${values.price[0]} to $${values.price[1]}.`,
        });
      }}
    />
  );
}
