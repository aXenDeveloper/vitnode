import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { ContentFormFieldSpec } from "@/content/admin/spec";

import { UserOptionRow } from "@/components/form/fields/input-users";

import type { ContentOptionsLoader } from "./field-component";

import { ContentRelationSetField } from "./relation-set-field";
import { contentOptionToUser } from "./user-option";

export const ContentUserSetField = (
  props: ItemAutoFormComponentProps & {
    loadOptions: ContentOptionsLoader;
    spec: ContentFormFieldSpec;
  },
) => (
  <ContentRelationSetField
    {...props}
    avatar
    renderOption={(option, chipSize) => (
      <UserOptionRow size={chipSize} user={contentOptionToUser(option)} />
    )}
  />
);
