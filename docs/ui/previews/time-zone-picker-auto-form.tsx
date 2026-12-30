import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormTimeZonePicker } from "@vitnode/core/components/form/fields/time-zone-picker";
import { toast } from "sonner";
import { z } from "zod";

const formSchema = z.object({
  timeZone: z.enum(
    ["UTC", "Europe/Warsaw", "America/Sao_Paulo", "Asia/Kolkata"],
    "Choose a time zone.",
  ),
});

const TimeZonePickerAutoFormPreview = () => (
  <AutoForm
    className="w-full max-w-sm"
    fields={[
      {
        id: "timeZone",
        component: props => (
          <AutoFormTimeZonePicker
            {...props}
            label="Event time zone"
            tip="Start and end times are shown in this zone."
          />
        ),
      },
    ]}
    formSchema={formSchema}
    onSubmit={values => {
      toast.success("Time zone chosen", {
        description: `${values.timeZone}, in this preview only.`,
      });
    }}
    submitButtonProps={{
      children: (
        <>
          <FloppyDiskIcon aria-hidden weight="duotone" />
          Save time zone
        </>
      ),
    }}
  />
);

export default TimeZonePickerAutoFormPreview;
