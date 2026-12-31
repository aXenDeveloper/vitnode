import { GlobeIcon, ShieldIcon, UsersIcon } from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { toast } from "sonner";
import { z } from "zod";

export default function SelectExample() {
  const formSchema = z.object({
    visibility: z.enum(["public", "members", "staff"]).default("public"),
  });

  return (
    <AutoForm
      className="w-full"
      fields={[
        {
          id: "visibility",
          component: props => (
            <AutoFormSelect
              {...props}
              label="Visibility"
              labels={[
                {
                  value: "public",
                  label: "Everyone",
                  icon: <GlobeIcon aria-hidden weight="duotone" />,
                  description: "Includes guests",
                },
                {
                  value: "members",
                  label: "Signed-in members",
                  icon: <UsersIcon aria-hidden weight="duotone" />,
                  description: "Requires an account",
                },
                {
                  value: "staff",
                  label: "Staff only",
                  icon: <ShieldIcon aria-hidden weight="duotone" />,
                  description: "Administrators and moderators",
                },
              ]}
              tip="Who can read threads in this category."
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={values => {
        toast.success("Category updated", {
          description: `Visibility: ${values.visibility}`,
        });
      }}
    />
  );
}
