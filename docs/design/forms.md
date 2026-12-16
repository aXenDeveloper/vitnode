# Forms

Reference: [auto-form](../../apps/web/content/docs/ui/auto-form.mdx) · [field](../../apps/web/content/docs/ui/field.mdx) · [select](../../apps/web/content/docs/ui/select.mdx) · [combobox](../../apps/web/content/docs/ui/combobox.mdx) · [cascader](../../apps/web/content/docs/ui/cascader.mdx) · [input-group](../../apps/web/content/docs/ui/input-group.mdx)

## AutoForm, always

Every form is `AutoForm` with a Zod schema. Validation, defaults, required markers and errors come from the schema, and Dialog and Sheet get their unsaved-changes guard from it.

```tsx
// Correct: plugins/newsroom/src/pages/letter-form.tsx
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
- For a server error on one field, call `setFormFieldError`, not a toast.
- These field components exist, in `components/form/fields/`: `AutoForm` + `Input`, `Textarea`, `Number`, `NullableNumber`, `Switch`, `Checkbox`, `RadioGroup`, `Select`, `Combobox`, `Cascader`, `DatePicker`, `DateTime`, `Color`, `EmojiIcon`, `Editor`, `File`, `Files`, `InputOTP`, `User`, `Roles`, `Array` (so `AutoFormTextarea`, `AutoFormUser` and so on). A new field type goes there.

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
- A length limit is a counter inside the input: an `inline-end` `InputGroupAddon` with `n/max` in `text-xs tabular-nums`, `text-warn` past the limit, and the reason in `FieldDescription`. Never a separate row under the field. Textareas use a `block-end` addon. Example: [input-group](../../apps/web/content/docs/ui/input-group.mdx#character-counter).
- Use bare `Input`, `InputGroup` and `Select` outside AutoForm only for search, filters and UI state. Don't shrink an input's text: below 16px, iOS zooms the page.

## Login and registration

Use the single-column Bay layout. Keep the provider buttons, passkey and email form together in a `FramePanel`, with the account switch in `FrameFooter`. Use the default VitNode input and button shapes. The illustration and mascot took space away from the form, and a method picker added a step before typing a password.

Keep the primary action beside its fields. Put Back, recovery-code switching, resend and change-email actions in the current step’s footer. Use `FrameFooter` on a page and `DialogFooter` for the SSO challenge. Keep “Forgot password?” beside the password label.
