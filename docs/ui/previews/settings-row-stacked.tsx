import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import { SettingsRow } from "@vitnode/core/components/ui/settings-row";

const SETTINGS = [
  {
    description: "Used for menus, emails and dates.",
    items: [
      { label: "English (United States)", value: "en" },
      { label: "Polski", value: "pl" },
      { label: "Deutsch", value: "de" },
    ],
    label: "Language",
  },
  {
    description: "Scheduled posts and digests follow this time zone.",
    items: [
      { label: "Warsaw (GMT+1)", value: "Europe/Warsaw" },
      { label: "London (GMT)", value: "Europe/London" },
      { label: "New York (GMT-5)", value: "America/New_York" },
    ],
    label: "Time zone",
  },
];

const SettingsRowStackedPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Language and region</CardTitle>
    </CardHeader>
    <CardPanel className="px-4" render={<ul />}>
      {SETTINGS.map(({ description, items, label }) => (
        <SettingsRow
          description={description}
          key={label}
          label={label}
          stacked
        >
          {props => (
            <Select defaultValue={items[0]?.value} items={items}>
              <SelectTrigger {...props} className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map(item => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </SettingsRow>
      ))}
    </CardPanel>
  </Card>
);

export default SettingsRowStackedPreview;
