# Forms

Reference: [auto-form](../../apps/demo/content/docs/ui/auto-form.mdx) · [field](../../apps/demo/content/docs/ui/field.mdx) · [select](../../apps/demo/content/docs/ui/select.mdx) · [combobox](../../apps/demo/content/docs/ui/combobox.mdx) · [cascader](../../apps/demo/content/docs/ui/cascader.mdx) · [input-group](../../apps/demo/content/docs/ui/input-group.mdx)

## Picker fields

Use the same 40px field and trailing caret for nested options, colors, emoji, icons, members and roles. Keep the clear button beside the trigger so clearing a value leaves the picker closed. Hide it on disabled fields.

Inset picker search fields by 8px. Keep the full field border and leave room for the focus outline on all four sides. `CommandInput` applies this treatment inside popovers, including member and role pickers and table filters.

Hover highlights follow the pointer. Arrow keys move focus immediately, including when a Cascader branch opens. Keep color swatches round and use the standard field radius for editable color values.

## AutoForm, always

Every form is `AutoForm` with a Zod schema. Validation, defaults, required markers and errors come from the schema, and Dialog and Sheet get their unsaved-changes guard from it.

```tsx
// Correct
const fields = [
  {
    id: "title",
    component: (props: ItemAutoFormComponentProps) => (
      <AutoFormInput {...props} label={t("title.label")} />
    ),
  },
];
<AutoForm fields={fields} formSchema={schema} onSubmit={onSubmit} />;

// Incorrect: no schema, no FieldError, no dirty guard
const [name, setName] = useState("");
<form>
  <Input value={name} onChange={e => setName(e.target.value)} />
</form>;
```

- In a Sheet, render `AutoFormSheetFooter` in the form's `layout`. With any other custom layout, use `AutoFormSubmitButton`.
- Use [steps](../../apps/demo/content/docs/ui/stepper-form.mdx) for an ordered flow. Use tabs when sections are independent. Keep `FormMessage` mounted so the error can fold away after a correction.
- Keep calendar values local. A date range stores two ISO date strings in order. A time picker stores a 24-hour `HH:mm` string. Tags store a list of strings.
- For a server error on one field, call `setFormFieldError`, not a toast.
- These field components exist, in `components/form/fields/`: `AutoForm` + `Input`, `Textarea`, `Number`, `NullableNumber`, `Switch`, `Checkbox`, `RadioGroup`, `Select`, `Combobox`, `Cascader`, `DatePicker`, `DateRangePicker`, `TimePicker`, `DateTime`, `TagInput`, `Color`, `EmojiIcon`, `Editor`, `File`, `Files`, `InputOTP`, `User`, `Roles`, `Array` (so `AutoFormTextarea`, `AutoFormUser` and so on). A new field type goes there.

## Choice control

```
A yes/no setting           → AutoFormSwitch (agree or opt-in → AutoFormCheckbox)
A user or a role           → AutoFormUser / AutoFormRoles
Server options, search, multiple, or more than 7 → AutoFormCombobox
Nested categories          → AutoFormCascader
2–5 options to compare     → AutoFormRadioGroup
Inline control outside a form (toolbar, row) → NativeSelect size="sm"
Default                    → AutoFormSelect
```

## Layout

- `Field orientation`: `vertical` (the default) for text controls, `horizontal` for a switch or checkbox beside its label, `responsive` for settings rows.
- In `AutoForm`, explanatory help (what happens, why, which time zone, an example) goes in the field's `tip`: a ? button beside the label that opens it in a popover. Keep `description` (`FieldDescription`) for one short line the user needs while typing, such as a format or a limit's reason. Help is never a placeholder. If a field's options fail to load, show an inline `role="alert"` inside that field.
- A length limit is a counter inside the input: an `inline-end` `InputGroupAddon` with `n/max` in `text-xs tabular-nums`, `text-warn` past the limit, and the reason in `FieldDescription`. Never a separate row under the field. Textareas use a `block-end` addon. Example: [input-group](../../apps/demo/content/docs/ui/input-group.mdx#character-counter).
- Use bare `Input`, `InputGroup` and `Select` outside AutoForm only for search, filters and UI state. Don't shrink an input's text: below 16px, iOS zooms the page.

## Login and registration

Use the single-column Bay layout. Keep the provider buttons, passkey and email form together in the `CardPanel` of a `<Card variant="secondary">`, with the account switch in `CardFooter`. Use the default VitNode input and button shapes. The illustration and mascot took space away from the form, and a method picker added a step before typing a password.

Keep the primary action beside its fields. Put Back, recovery-code switching, resend and change-email actions in the current step’s footer. Use `CardFooter` on a page and `DialogFooter` for the SSO challenge. Keep “Forgot password?” beside the password label.
