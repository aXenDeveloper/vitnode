import {
  AutoForm,
  type ItemAutoFormComponentProps,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormFieldFrame } from "@vitnode/core/components/form/common/field-frame";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormUser } from "@vitnode/core/components/form/fields/input-users";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSwitch } from "@vitnode/core/components/form/fields/switch";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { FormControl } from "@vitnode/core/components/ui/form";
import { Input } from "@vitnode/core/components/ui/input";
import {
  readAdminUserSearch,
  useAdminPermission,
} from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

import type { Edition, Resource } from "../schemas";

import {
  editionInput,
  grantInput,
  maxUploadBytes,
  releaseFields,
  resourceInput,
} from "../schemas";
import { plugin, useManage, useSave } from "./shared";

interface FormProps {
  close: () => void;
}
const formClass = "flex min-h-0 flex-1 flex-col gap-0";
const contents = (label: string, ...fields: React.ReactNode[]) => (
  <>
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
      {fields}
    </div>
    <AutoFormSheetFooter submitLabel={label} />
  </>
);

export const ResourceForm = ({
  item,
  close,
}: FormProps & { item?: Resource }) => {
  const m = useManage();
  const save = useSave();
  const { name, description, published } = resourceInput.shape;
  return (
    <AutoForm
      className={formClass}
      fields={[
        {
          id: "name",
          component: p => <AutoFormInput {...p} label={m("name")} />,
        },
        {
          id: "description",
          component: p => (
            <AutoFormTextarea {...p} label={m("description")} rows={5} />
          ),
        },
        {
          id: "published",
          component: p => (
            <AutoFormSwitch {...p} label={m("publish")} tip={m("visibility")} />
          ),
        },
      ]}
      formSchema={z.object({
        name: name.default(item?.name ?? ""),
        description: description.default(item?.description ?? ""),
        published: published.default(item?.published ?? false),
      })}
      layout={r =>
        contents(m(item ? "save" : "new"), r.name, r.description, r.published)
      }
      onSubmit={async values =>
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/resource",
            args: { body: { ...values, id: item?.id } },
          }),
          m("saved"),
          values.name,
          close,
        )
      }
    />
  );
};

export const EditionForm = ({
  resourceId,
  close,
}: FormProps & { resourceId: number }) => {
  const m = useManage();
  const save = useSave();
  return (
    <AutoForm
      className={formClass}
      formSchema={editionInput
        .omit({ resourceId: true })
        .extend({ free: editionInput.shape.free.default(false) })}
      fields={[
        {
          id: "name",
          component: p => <AutoFormInput {...p} label={m("edition_name")} />,
        },
        {
          id: "free",
          component: p => (
            <AutoFormSwitch {...p} label={m("free")} tip={m("access")} />
          ),
        },
      ]}
      layout={r => contents(m("edition"), r.name, r.free)}
      onSubmit={async values =>
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/edition",
            args: { body: { ...values, resourceId } },
          }),
          m("added"),
          values.name,
          close,
        )
      }
    />
  );
};

const PackageField = ({ field }: ItemAutoFormComponentProps) => {
  const m = useManage();
  return (
    <AutoFormFieldFrame description={m("formats")} label={m("file")}>
      <FormControl>
        <Input
          accept=".pdf,.zip"
          name={field.name}
          onBlur={field.onBlur}
          onChange={event => field.onChange(event.target.files?.[0])}
          type="file"
        />
      </FormControl>
    </AutoFormFieldFrame>
  );
};

export const ReleaseForm = ({
  edition,
  close,
}: FormProps & { edition: Edition }) => {
  const m = useManage();
  const save = useSave();
  return (
    <AutoForm
      className={formClass}
      formSchema={releaseFields
        .omit({ editionId: true })
        .extend({ file: z.file().max(maxUploadBytes) })}
      fields={[
        {
          id: "version",
          component: p => (
            <AutoFormInput {...p} label={m("version")} placeholder="1.0.0" />
          ),
        },
        { id: "file", component: p => <PackageField {...p} /> },
        {
          id: "changelog",
          component: p => (
            <AutoFormTextarea {...p} label={m("changelog")} rows={5} />
          ),
        },
      ]}
      layout={r => contents(m("release"), r.version, r.file, r.changelog)}
      onSubmit={async ({ file, changelog, version }) => {
        const formData = new FormData();
        formData.set("editionId", String(edition.id));
        formData.set("file", file);
        formData.set("version", version);
        formData.set("changelog", changelog);
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/release",
            formData,
          }),
          m("uploaded"),
          edition.name + " " + version,
          close,
        );
      }}
    />
  );
};

const duration = grantInput.shape.days.default(30);
const manualLicense = z.object({
  userId: grantInput.shape.userId,
  days: duration,
  downloadDays: duration,
  updateDays: duration,
  activationLimit: grantInput.shape.activationLimit.default(1),
});
export const GrantForm = ({
  edition,
  close,
}: FormProps & { edition: Edition }) => {
  const m = useManage();
  const save = useSave();
  const canSearch = useAdminPermission({
    plugin: "@vitnode/core",
    module: "users",
    permission: "can_view",
  });
  return (
    <AutoForm
      className={formClass}
      formSchema={manualLicense}
      fields={[
        {
          id: "userId",
          component: p =>
            canSearch ? (
              <AutoFormUser
                {...p}
                label={m("member")}
                search={readAdminUserSearch}
              />
            ) : (
              <AutoFormNumber {...p} label={m("member_id")} min={1} />
            ),
        },
        {
          id: "days",
          component: p => (
            <AutoFormNumber {...p} label={m("days")} min={1} max={3650} />
          ),
        },
        {
          id: "downloadDays",
          component: p => (
            <AutoFormNumber
              {...p}
              label={m("download_days")}
              min={1}
              max={3650}
            />
          ),
        },
        {
          id: "updateDays",
          component: p => (
            <AutoFormNumber
              {...p}
              label={m("update_days")}
              min={1}
              max={3650}
            />
          ),
        },
        {
          id: "activationLimit",
          component: p => (
            <AutoFormNumber {...p} label={m("limit")} min={1} max={100} />
          ),
        },
      ]}
      layout={r =>
        contents(
          m("grant"),
          r.userId,
          r.days,
          r.downloadDays,
          r.updateDays,
          r.activationLimit,
        )
      }
      onSubmit={async values =>
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/grant",
            args: { body: { ...values, editionId: edition.id } },
          }),
          m("granted"),
          edition.name + " · " + m("member") + " #" + String(values.userId),
          close,
        )
      }
    />
  );
};
