import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormInput } from '@vitnode/core/components/form/fields/input'
import { AutoFormTextarea } from '@vitnode/core/components/form/fields/textarea'
import { toast } from 'sonner'
import { z } from 'zod'

const formSchema = z.object({
  name: z.string().min(3).max(60).default('Night Owls'),
  tagline: z
    .string()
    .max(80)
    .default('A forum for people who code after midnight'),
  email: z.email().default('hello@nightowls.example'),
  welcome: z
    .string()
    .max(500)
    .default('Say hi in the introductions board before you post.'),
  rules: z
    .string()
    .max(1000)
    .default('Be kind. No spam. Keep threads on topic.'),
})

export default function AutoFormStickyFooterExample() {
  return (
    <div className="bg-background h-96 w-full overflow-y-auto rounded-lg border px-4 pt-4">
      <AutoForm
        fields={[
          {
            id: 'name',
            component: (props) => (
              <AutoFormInput {...props} label="Community name" />
            ),
          },
          {
            id: 'tagline',
            component: (props) => <AutoFormInput {...props} label="Tagline" />,
          },
          {
            id: 'email',
            component: (props) => (
              <AutoFormInput {...props} label="Contact email" type="email" />
            ),
          },
          {
            id: 'welcome',
            component: (props) => (
              <AutoFormTextarea {...props} label="Welcome message" />
            ),
          },
          {
            id: 'rules',
            component: (props) => (
              <AutoFormTextarea {...props} label="Community rules" />
            ),
          },
        ]}
        formSchema={formSchema}
        onSubmit={(values, form) => {
          form.reset(values)
          toast.success('Settings saved', { description: values.name })
        }}
        stickyFooter
      />
    </div>
  )
}
