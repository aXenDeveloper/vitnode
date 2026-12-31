import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  FilterBuilder,
  type FilterBuilderValue,
} from "@vitnode/core/components/ui/filter-builder";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import React from "react";

const FIELDS = [
  {
    id: "role",
    label: "Role",
    options: [
      { label: "Administrator", value: "administrator" },
      { label: "Moderator", value: "moderator" },
      { label: "Member", value: "member" },
    ],
  },
  {
    id: "status",
    label: "Status",
    options: [
      { label: "Active", value: "active" },
      { label: "On hold", value: "hold" },
    ],
  },
];
const MEMBERS = [
  { name: "Maya Chen", role: "administrator", status: "active" },
  { name: "Noah Patel", role: "moderator", status: "active" },
  { name: "Ada Nowak", role: "moderator", status: "hold" },
  { name: "Leo Martin", role: "member", status: "active" },
  { name: "Iris Berg", role: "member", status: "hold" },
];
const INITIAL: FilterBuilderValue = {
  role: ["administrator", "moderator"],
  status: ["active"],
};

const labelOf = (id: string, value: string) =>
  FIELDS.find(field => field.id === id)?.options.find(
    option => option.value === value,
  )?.label;

const FilterBuilderMultiplePreview = () => {
  const [draft, setDraft] = React.useState(INITIAL);
  const [applied, setApplied] = React.useState(INITIAL);
  const matches = (id: string, value: string) =>
    !applied[id]?.length || applied[id].includes(value);
  const results = MEMBERS.filter(
    member => matches("role", member.role) && matches("status", member.status),
  );

  return (
    <div className="not-prose bg-background flex w-full flex-col gap-4 rounded-xl border p-3">
      <form
        aria-label="Member filters"
        className="flex flex-col gap-3"
        onSubmit={event => {
          event.preventDefault();
          setApplied(draft);
        }}
      >
        <FilterBuilder
          fields={FIELDS}
          onChange={setDraft}
          renderEditor={({ field, onChange, values }) => (
            <Select
              items={field.options}
              multiple
              onValueChange={next =>
                onChange(
                  Array.isArray(next)
                    ? next.filter(value => typeof value === "string")
                    : [],
                )
              }
              value={values}
            >
              <SelectTrigger aria-label={field.label} className="w-full">
                <SelectValue placeholder={`Any ${field.label.toLowerCase()}`} />
              </SelectTrigger>
              <SelectContent>
                {field.options.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          value={draft}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            onClick={() => setDraft({})}
            size="sm"
            type="button"
            variant="ghost"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Clear all
          </Button>
          <Button size="sm" type="submit">
            <CheckIcon aria-hidden />
            Show results
          </Button>
        </div>
      </form>
      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-sm" role="status">
          {results.length} of {MEMBERS.length} members
        </p>
        <ul className="divide-y rounded-xl border">
          {results.map(member => (
            <li
              className="flex flex-wrap justify-between gap-x-3 px-4 py-2.5 text-sm"
              key={member.name}
            >
              <span className="font-medium">{member.name}</span>
              <span className="text-muted-foreground">
                {labelOf("role", member.role)} ·{" "}
                {labelOf("status", member.status)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default FilterBuilderMultiplePreview;
