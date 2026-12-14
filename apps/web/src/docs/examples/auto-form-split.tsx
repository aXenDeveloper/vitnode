import type {
  AutoFormFileValue,
  FileUploadOptions,
} from '@vitnode/core/components/form/fields/file'
import type { UserOption } from '@vitnode/core/components/form/fields/input-users'
import type { RoleOption } from '@vitnode/core/components/form/fields/roles'

import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormArray } from '@vitnode/core/components/form/fields/array'
import { AutoFormCascader } from '@vitnode/core/components/form/fields/cascader'
import { AutoFormCheckbox } from '@vitnode/core/components/form/fields/checkbox'
import { AutoFormColor } from '@vitnode/core/components/form/fields/color'
import { AutoFormCombobox } from '@vitnode/core/components/form/fields/combobox'
import { AutoFormDatePicker } from '@vitnode/core/components/form/fields/date-picker'
import { AutoFormDateTime } from '@vitnode/core/components/form/fields/date-time'
import { AutoFormEditor } from '@vitnode/core/components/form/fields/editor'
import { AutoFormEmojiIcon } from '@vitnode/core/components/form/fields/emoji-icon'
import { AutoFormFile } from '@vitnode/core/components/form/fields/file'
import { AutoFormFiles } from '@vitnode/core/components/form/fields/files'
import { AutoFormInput } from '@vitnode/core/components/form/fields/input'
import { AutoFormInputOTP } from '@vitnode/core/components/form/fields/input-otp'
import { AutoFormRoles } from '@vitnode/core/components/form/fields/input-roles'
import { AutoFormUser } from '@vitnode/core/components/form/fields/input-users'
import { AutoFormNullableNumber } from '@vitnode/core/components/form/fields/nullable-number'
import { AutoFormNumber } from '@vitnode/core/components/form/fields/number'
import { AutoFormRadioGroup } from '@vitnode/core/components/form/fields/radio-group'
import { AutoFormSelect } from '@vitnode/core/components/form/fields/select'
import { AutoFormSlider } from '@vitnode/core/components/form/fields/slider'
import { AutoFormSwitch } from '@vitnode/core/components/form/fields/switch'
import { AutoFormTextarea } from '@vitnode/core/components/form/fields/textarea'
import { EMOJI_ICON_MAX_LENGTH } from '@vitnode/core/lib/emoji-icon'
import { toast } from 'sonner'
import { z } from 'zod'

import { locations } from './cascader-options'

const ROLES: RoleOption[] = [
  {
    color: '#ef4444',
    id: 1,
    name: [{ languageCode: 'en', name: 'Moderator' }],
  },
  { color: '#3b82f6', id: 2, name: [{ languageCode: 'en', name: 'Editor' }] },
  { color: null, id: 3, name: [{ languageCode: 'en', name: 'Member' }] },
]

const PEOPLE: UserOption[] = [
  { avatarColor: '3b82f6', id: 1, name: 'Ada Lovelace', nameCode: 'ada' },
  { avatarColor: 'ef4444', id: 2, name: 'Grace Hopper', nameCode: 'grace' },
]

const CATEGORIES = [
  { value: 'general', label: 'General discussion' },
  { value: 'plugins', label: 'Plugins & themes' },
  { value: 'support', label: 'Help & support' },
]

const MAX_BYTES = 5 * 1024 * 1024

let nextFileId = 1

const fakeUpload = async (
  file: File,
  { onProgress }: FileUploadOptions,
): Promise<AutoFormFileValue> => {
  onProgress(1)

  return Promise.resolve({
    id: nextFileId++,
    mimeType: file.type,
    name: file.name,
    size: file.size,
    url: URL.createObjectURL(file),
  })
}

const formSchema = z.object({
  name: z.string().min(2).max(50).default('VitNode Community'),
  welcome: z
    .string()
    .max(300)
    .default('Say hi in the introductions forum!')
    .describe('Shown to new members on their first visit.'),
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  language: z.enum(['en', 'pl', 'de']).default('en'),
  category: z.enum(['general', 'plugins', 'support']).default('general'),
  office: z.string().optional(),
  perPage: z.number().int().min(5).max(100).default(20),
  maxUpload: z.number().int().min(1).nullable().default(null),
  volume: z.number().min(0).max(100).default(40),
  allowUploads: z.boolean().default(true),
  maxFileSize: z.number().int().min(1).default(2048),
  acceptTerms: z.boolean().default(false),
  color: z.string().default('hsl(215, 81%, 52%)'),
  prefix: z.string().max(EMOJI_ICON_MAX_LENGTH).default('icon:shield-check'),
  launchDate: z.iso.date().optional(),
  opensAt: z.string().nullable().default(null),
  code: z.string().length(6).regex(/^\d+$/).default('123456'),
  logo: z.number().nullable().default(null),
  gallery: z.array(z.number()).max(4).default([]),
  roleIds: z.array(z.number()).default([]),
  ownerId: z.number().optional(),
  links: z
    .array(z.object({ title: z.string(), url: z.string() }))
    .default([{ title: 'Docs', url: 'https://vitnode.com/docs' }]),
  rules: z.string().default('<p>Be kind. No spam.</p>'),
})

export default function AutoFormSplitExample() {
  return (
    <AutoForm
      className="w-full"
      fieldLayout="split"
      fields={[
        {
          id: 'name',
          component: (props) => (
            <AutoFormInput
              {...props}
              description="Shown in the header and in emails."
              label="Community name"
              tip="Changing it does not change your domain."
            />
          ),
        },
        {
          id: 'welcome',
          component: (props) => (
            <AutoFormTextarea {...props} label="Welcome message" />
          ),
        },
        {
          id: 'theme',
          component: (props) => (
            <AutoFormRadioGroup
              {...props}
              description="What members see before they pick their own."
              label="Default theme"
              labels={[
                { value: 'system', label: 'System preference' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          ),
        },
        {
          id: 'language',
          component: (props) => (
            <AutoFormSelect
              {...props}
              description="Used for guests and new accounts."
              label="Language"
              labels={[
                { value: 'en', label: 'English' },
                { value: 'pl', label: 'Polski' },
                { value: 'de', label: 'Deutsch' },
              ]}
            />
          ),
        },
        {
          id: 'category',
          component: (props) => (
            <AutoFormCombobox
              {...props}
              description="Where new topics land by default."
              label="Default category"
              labels={CATEGORIES}
            />
          ),
        },
        {
          id: 'office',
          component: (props) => (
            <AutoFormCascader
              {...props}
              description="Used for meetup suggestions."
              label="Location"
              options={locations}
            />
          ),
        },
        {
          id: 'perPage',
          component: (props) => (
            <AutoFormNumber
              {...props}
              description="How many topics fit on one page."
              label="Topics per page"
              unitLabel="topics"
            />
          ),
        },
        {
          id: 'maxUpload',
          component: (props) => (
            <AutoFormNullableNumber
              {...props}
              description="Total storage for one member."
              label="Storage limit"
              orLabel="or"
              toggleLabel="Unlimited"
              unitLabel="MB"
            />
          ),
        },
        {
          id: 'volume',
          component: (props) => (
            <AutoFormSlider
              {...props}
              description="How loud notification sounds play."
              label="Volume"
            />
          ),
        },
        {
          id: 'allowUploads',
          component: (props) => (
            <AutoFormSwitch
              {...props}
              description="Turn it off to make the site read-only for files."
              label="Allow uploads"
            />
          ),
          children: [
            {
              id: 'maxFileSize',
              component: (props) => (
                <AutoFormNumber
                  {...props}
                  label="Maximum file size"
                  unitLabel="kB"
                />
              ),
            },
          ],
        },
        {
          id: 'acceptTerms',
          component: (props) => (
            <AutoFormCheckbox
              {...props}
              description="Ask new members to accept the rules first."
              label="Require terms"
            />
          ),
        },
        {
          id: 'color',
          component: (props) => (
            <AutoFormColor
              {...props}
              description="Buttons, links and highlights."
              label="Brand color"
            />
          ),
        },
        {
          id: 'prefix',
          component: (props) => (
            <AutoFormEmojiIcon
              {...props}
              allowRemove
              description="Shown before every staff name."
              label="Staff badge"
            />
          ),
        },
        {
          id: 'launchDate',
          component: (props) => (
            <AutoFormDatePicker {...props} label="Launch date" />
          ),
        },
        {
          id: 'opensAt',
          component: (props) => (
            <AutoFormDateTime
              {...props}
              description="Leave empty to stay open."
              label="Opens at"
            />
          ),
        },
        {
          id: 'code',
          component: (props) => (
            <AutoFormInputOTP
              {...props}
              description="From your authenticator app."
              label="Confirmation code"
            />
          ),
        },
        {
          id: 'logo',
          component: (props) => (
            <AutoFormFile
              {...props}
              allowedExtensions={['.png', '.jpg', '.webp']}
              description="Square, at least 256 px."
              label="Logo"
              maxBytes={MAX_BYTES}
              onUpload={fakeUpload}
            />
          ),
        },
        {
          id: 'gallery',
          component: (props) => (
            <AutoFormFiles
              {...props}
              allowedExtensions={['.png', '.jpg', '.webp']}
              label="Gallery"
              maxBytes={MAX_BYTES}
              maxItems={4}
              onUpload={fakeUpload}
            />
          ),
        },
        {
          id: 'roleIds',
          component: (props) => (
            <AutoFormRoles
              {...props}
              description="Who can post announcements."
              label="Roles"
              multiple
              search={async (value) =>
                Promise.resolve(
                  ROLES.filter((role) =>
                    role.name[0].name
                      .toLowerCase()
                      .includes(value.toLowerCase()),
                  ),
                )
              }
            />
          ),
        },
        {
          id: 'ownerId',
          component: (props) => (
            <AutoFormUser
              {...props}
              label="Owner"
              search={async (value) =>
                Promise.resolve(
                  PEOPLE.filter((person) =>
                    person.name.toLowerCase().includes(value.toLowerCase()),
                  ),
                )
              }
            />
          ),
        },
        {
          id: 'links',
          component: (props) => (
            <AutoFormArray
              {...props}
              addButtonLabel="Add link"
              description="Shown in the footer."
              fields={[
                {
                  id: 'title',
                  component: (p) => <AutoFormInput {...p} label="Title" />,
                },
                {
                  id: 'url',
                  component: (p) => <AutoFormInput {...p} label="URL" />,
                },
              ]}
              label="Footer links"
            />
          ),
        },
        {
          id: 'rules',
          component: (props) => (
            <AutoFormEditor
              {...props}
              description="Members accept these when they sign up."
              label="Rules"
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={() => {
        toast.success('Settings saved', {
          description: 'Every field passed validation.',
        })
      }}
      submitButtonProps={{ children: 'Save settings' }}
    />
  )
}
