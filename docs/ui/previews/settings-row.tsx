import {
  AtIcon,
  EnvelopeSimpleIcon,
  SpeakerHighIcon,
} from "@phosphor-icons/react/ssr";
import {
  Card,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SettingsRow } from "@vitnode/core/components/ui/settings-row";
import { Switch } from "@vitnode/core/components/ui/switch";

const SETTINGS = [
  {
    checked: true,
    description: "A summary of new replies every Monday.",
    icon: EnvelopeSimpleIcon,
    label: "Weekly digest",
  },
  {
    checked: true,
    description: "An email when someone mentions you in a topic.",
    icon: AtIcon,
    label: "Mentions",
  },
  {
    checked: false,
    description: "Plays when a new message arrives while the site is open.",
    icon: SpeakerHighIcon,
    label: "Message sound",
  },
];

const SettingsRowPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Notifications</CardTitle>
    </CardHeader>
    <CardPanel className="px-4" render={<ul />}>
      {SETTINGS.map(({ checked, ...setting }) => (
        <SettingsRow key={setting.label} {...setting}>
          {props => <Switch {...props} defaultChecked={checked} />}
        </SettingsRow>
      ))}
    </CardPanel>
    <CardFooter>Changes apply only to this preview.</CardFooter>
  </Card>
);

export default SettingsRowPreview;
