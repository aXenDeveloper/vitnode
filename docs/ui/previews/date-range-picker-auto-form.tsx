import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormDateRangePicker } from "@vitnode/core/components/form/fields/date-range-picker";
import { toast } from "sonner";
import { z } from "zod";

const formSchema = z.object({
  dates: z.tuple([z.iso.date(), z.iso.date()]).optional(),
});

export default function DateRangePickerAutoFormExample() {
  return (
    <AutoForm
      className="w-full max-w-sm"
      fields={[
        {
          id: "dates",
          component: props => (
            <AutoFormDateRangePicker
              {...props}
              label="Report dates"
              placeholder="All dates"
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={({ dates }) => {
        toast.success("Report dates saved", {
          description: dates ? dates.join(" – ") : "Includes all dates.",
        });
      }}
    />
  );
}
