import { Cascader } from "@vitnode/core/components/ui/cascader";
import { Label } from "@vitnode/core/components/ui/label";
import React from "react";

import { locations } from "../../previews/cascader-options";
import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  disabled: boolean;
  display: "inline" | "stacked";
  expandTrigger: "click" | "hover";
  layout: "columns" | "drill";
  placeholder: string;
  searchable: boolean;
  selectableBranches: boolean;
  separator: string;
  showClear: boolean;
}

const CascaderStage = ({ values }: { values: Values }) => {
  const labelId = React.useId();
  const [office, setOffice] = React.useState<null | string>("krakow");

  return (
    <div className="flex w-80 flex-col gap-2">
      <Label id={labelId}>Office</Label>
      <Cascader
        aria-labelledby={labelId}
        disabled={values.disabled}
        display={values.display}
        expandTrigger={values.expandTrigger}
        layout={values.layout}
        onValueChange={setOffice}
        options={locations}
        placeholder={values.placeholder || undefined}
        searchable={values.searchable}
        selectableBranches={values.selectableBranches}
        separator={values.separator || undefined}
        showClear={values.showClear}
        value={office}
      />
    </div>
  );
};

export default definePlayground<Values>({
  initial: {
    disabled: false,
    display: "inline",
    expandTrigger: "click",
    layout: "drill",
    placeholder: "Pick an office",
    searchable: true,
    selectableBranches: false,
    separator: "",
    showClear: true,
  },
  controls: {
    searchable: { kind: "boolean" },
    selectableBranches: { kind: "boolean" },
    display: { kind: "select" },
    layout: { kind: "select" },
    expandTrigger: {
      kind: "select",
      disabled: values => values.layout !== "columns",
    },
    showClear: { kind: "boolean" },
    separator: { kind: "text", placeholder: " / " },
    placeholder: { kind: "text", placeholder: "Select an option" },
    disabled: { kind: "boolean" },
  },
  render: values => <CascaderStage values={values} />,
  code: values => ({
    name: "Cascader",
    props: {
      "aria-labelledby": "office-label",
      onValueChange: { expression: "setOffice" },
      options: { expression: "locations" },
      placeholder: values.placeholder || undefined,
      searchable: values.searchable,
      selectableBranches: values.selectableBranches,
      display: unlessDefault(values.display, "inline"),
      layout: unlessDefault(values.layout, "drill"),
      expandTrigger:
        values.layout === "columns"
          ? unlessDefault(values.expandTrigger, "click")
          : undefined,
      showClear: values.showClear,
      separator: values.separator || undefined,
      disabled: values.disabled,
      value: { expression: "office" },
    },
  }),
});
