import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormTimePicker } from "@vitnode/core/components/form/fields/time-picker";
import { toast } from "sonner";
import { z } from "zod";

const formSchema = z.object({
  sendAt: z.iso.time({ precision: -1, error: "Choose a delivery time." }),
});

const TimePickerExample = () => (
  <AutoForm
    className="w-full max-w-72"
    fields={[
      {
        id: "sendAt",
        component: props => (
          <AutoFormTimePicker
            {...props}
            description="Choose a time between 8 AM and 6 PM."
            label="Send daily digest at"
            max="18:00"
            min="08:00"
            step={30}
          />
        ),
      },
    ]}
    formSchema={formSchema}
    onSubmit={({ sendAt }) => {
      toast.success("Delivery time saved", {
        description: `The daily digest is scheduled for ${sendAt}.`,
      });
    }}
  />
);

export default TimePickerExample;
