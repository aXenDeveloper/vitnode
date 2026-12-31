import { CreditCardIcon, PencilSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  SubscriptionManager,
  type SubscriptionManagerLabels,
  type SubscriptionPlan,
} from "@vitnode/core/components/ui/subscription-manager";
import React from "react";

const CARDS = [
  { detail: "Expires 08/28", name: "Card ending in 4821" },
  { detail: "Expires 11/29", name: "Card ending in 1067" },
];

const PLANS: SubscriptionPlan[] = [
  {
    description: "2,000 emails a month",
    id: "basic",
    name: "Basic",
    price: 12,
    usageLimit: 2000,
  },
  {
    description: "10,000 emails a month",
    features: [
      "10,000 emails a month",
      "Automatic translations",
      "A custom domain",
      "Daily backups",
    ],
    id: "community",
    name: "Community",
    price: 24,
    usageLimit: 10_000,
  },
  {
    description: "50,000 emails a month",
    features: ["50,000 emails a month", "Single sign-on", "Hourly backups"],
    id: "growth",
    name: "Growth",
    price: 45,
    usageLimit: 50_000,
  },
  {
    description: "Unlimited emails",
    features: ["Unlimited emails", "Single sign-on", "Hourly backups"],
    id: "scale",
    name: "Scale",
    price: 90,
  },
];

const labels: SubscriptionManagerLabels = {
  active: "Active",
  back: "Back",
  cancelPlan: "Cancel plan",
  changed: plan => `You’re on ${plan} now`,
  changePlan: "Change plan",
  confirmDescription:
    "Nothing changes until then, and you can resume the plan any time before that day.",
  confirmTitle: (plan, date) => `${plan} ends on ${date}`,
  continue: "Continue",
  current: "Current",
  difference: (change, due) =>
    due
      ? `${change}. You pay ${due} today for the rest of this month.`
      : `${change}. The new price starts when the plan renews.`,
  ends: date => `Ends ${date}`,
  keepPlan: "Keep plan",
  losing: "Your community loses",
  perMonth: "/mo",
  pickPlan: "Pick a plan to compare the price.",
  reasonTitle: "Why are you canceling?",
  renews: date => `Renews on ${date}`,
  resumePlan: "Resume plan",
  step: (current, total) => `Step ${current} of ${total}`,
  switchPlan: "Switch plan",
  switchTo: plan => `Switch to ${plan}`,
  until: date => `Yours until ${date}`,
  usageLimit: limit => `of ${limit}`,
  usageUnlimited: "Unlimited",
};

const SubscriptionManagerPreview = () => {
  const [planId, setPlanId] = React.useState("community");
  const [canceled, setCanceled] = React.useState(false);
  const [card, setCard] = React.useState(0);
  const price = PLANS.find(({ id }) => id === planId)?.price ?? 0;

  return (
    <SubscriptionManager
      canceled={canceled}
      className="not-prose max-w-md"
      currency="USD"
      // Half of the month is left.
      dueNow={plan => (plan.price - price) / 2}
      labels={labels}
      onCancel={() => setCanceled(true)}
      onPlanChange={setPlanId}
      onResume={() => setCanceled(false)}
      payment={{
        ...CARDS[card],
        action: (
          <Button
            onClick={() => setCard(current => (current + 1) % CARDS.length)}
            size="sm"
            variant="outline"
          >
            <PencilSimpleIcon aria-hidden weight="duotone" />
            Update
          </Button>
        ),
        icon: <CreditCardIcon aria-hidden weight="duotone" />,
      }}
      plan={planId}
      plans={PLANS}
      reasons={[
        "It costs too much",
        "A feature is missing",
        "We’re moving elsewhere",
        "It was a short project",
        "Another reason",
      ]}
      renewsOn="April 1"
      title="Your plan"
      usage={{ label: "Emails this month", used: 1640 }}
    />
  );
};

export default SubscriptionManagerPreview;
