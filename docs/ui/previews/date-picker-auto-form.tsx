import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormDatePicker } from "@vitnode/core/components/form/fields/date-picker";
import { toast } from "sonner";
import { z } from "zod";

const today = new Date();

export default function DatePickerAutoFormExample() {
  const formSchema = z.object({
    birthday: z.iso.date("Pick your birthday."),
    anniversary: z.iso.date().optional(),
  });

  return (
    <AutoForm
      className="w-72 max-w-full"
      fields={[
        {
          id: "birthday",
          component: props => (
            <AutoFormDatePicker
              {...props}
              calendarProps={{
                captionLayout: "dropdown",
                disabled: { after: today },
                endMonth: today,
                startMonth: new Date(today.getFullYear() - 100, 0),
              }}
              description="Use the year menu to jump to your birth year."
              label="Birthday"
            />
          ),
        },
        {
          id: "anniversary",
          component: props => (
            <AutoFormDatePicker {...props} label="Community anniversary" />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={values => {
        toast.success("Dates saved", {
          description: [values.birthday, values.anniversary]
            .filter(Boolean)
            .join(" · "),
        });
      }}
      submitButtonProps={{
        children: (
          <>
            <FloppyDiskIcon aria-hidden weight="duotone" />
            Save dates
          </>
        ),
      }}
    />
  );
}
