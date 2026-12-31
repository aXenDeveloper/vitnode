import type { AnyFormFieldApi } from "@/components/form/auto-form";
import type {
  ContentFormFieldSpec,
  ContentFormSpec,
} from "@/content/admin/spec";

import { useFormApi } from "@/components/ui/form";
import {
  lockedSlugLanguages,
  syncSlugFromSource,
} from "@/content/admin/slug-sync";

export interface ContentSlugTarget {
  /** Languages whose slug is already saved, so the title no longer moves it. */
  locked: ReadonlySet<string>;
  spec: ContentFormFieldSpec;
}

/**
 * Hands a slug's source field (a title, a name) an `onChange` that also fills
 * in the slugs derived from it - see `syncSlugFromSource` for when one moves.
 */
export const ContentSlugSource = ({
  children,
  field,
  localized,
  targets,
}: {
  children: (field: AnyFormFieldApi) => React.ReactNode;
  field: AnyFormFieldApi;
  localized: boolean;
  targets: readonly ContentSlugTarget[];
}) => {
  const { form } = useFormApi();

  const onChange: AnyFormFieldApi["onChange"] = change => {
    const after: unknown =
      change !== null && typeof change === "object" && "target" in change
        ? (change as { target: { value?: unknown } }).target.value
        : change;

    for (const target of targets) {
      const next = syncSlugFromSource({
        after,
        before: field.value,
        locked: target.locked,
        localized,
        maxLength: target.spec.maxLength,
        slug: form.getFieldValue(target.spec.name),
      });
      if (next !== undefined) form.setFieldValue(target.spec.name, next);
    }

    field.onChange(change);
  };

  return <>{children({ ...field, onChange })}</>;
};

/**
 * The slugs to fill in from each source field, by its name. A slug follows its
 * source while the author types, except in the languages it is already saved
 * in - an edit never moves a live address.
 */
export const contentSlugTargets = ({
  isSaved,
  spec,
  values,
}: {
  isSaved: boolean;
  spec: ContentFormSpec;
  values: Record<string, unknown> | undefined;
}): ReadonlyMap<string, readonly ContentSlugTarget[]> => {
  const byName = new Map<string, ContentFormFieldSpec>();
  for (const fieldSpec of spec.fields) {
    if (!byName.has(fieldSpec.name)) byName.set(fieldSpec.name, fieldSpec);
  }

  const bySource = new Map<string, ContentSlugTarget[]>();
  for (const fieldSpec of spec.fields) {
    if (fieldSpec.kind !== "slug" || fieldSpec.slugSource === undefined) {
      continue;
    }

    const source = byName.get(fieldSpec.slugSource);
    if (!source || source.localized !== fieldSpec.localized) continue;

    bySource.set(fieldSpec.slugSource, [
      ...(bySource.get(fieldSpec.slugSource) ?? []),
      {
        locked: isSaved
          ? lockedSlugLanguages(
              values?.[fieldSpec.name],
              fieldSpec.localized === true,
            )
          : new Set(),
        spec: fieldSpec,
      },
    ]);
  }

  return bySource;
};
