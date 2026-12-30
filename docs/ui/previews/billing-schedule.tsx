import {
  BillingSchedule,
  type BillingScheduleLabels,
  type BillingScheduleProduct,
  type BillingScheduleValue,
} from "@vitnode/core/components/ui/billing-schedule";
import React from "react";

const products: BillingScheduleProduct[] = [
  {
    id: "migration",
    name: "Forum migration",
    price: 2499,
    repeats: "once",
    timing: "advance",
  },
  {
    id: "hosting",
    name: "Managed hosting",
    price: 180,
    repeats: "monthly",
    timing: "advance",
  },
  {
    id: "support",
    name: "Priority support",
    price: 350,
    repeats: "monthly",
    timing: "arrears",
  },
  {
    id: "review",
    name: "Security review",
    price: 750,
    repeats: "quarterly",
    timing: "arrears",
  },
  {
    id: "training",
    name: "Staff training",
    price: 600,
    repeats: "once",
    timing: "advance",
  },
];

const labels: BillingScheduleLabels = {
  addDiscount: "Add discount",
  addMinimum: "Add minimum",
  addProduct: "Add product",
  discount: "Discount",
  duration: "Duration",
  durations: {
    0: "Milestone",
    1: "1 month",
    3: "3 months",
    6: "6 months",
    12: "12 months",
  },
  firstInvoice: "First invoice",
  frequencies: {
    once: "Once",
    monthly: "Monthly",
    quarterly: "Quarterly",
    yearly: "Yearly",
  },
  minimum: "Minimum",
  minimumApplies: "Minimum applies",
  name: "Name",
  phaseTotal: "Phase total",
  price: "Price",
  remove: name => `Remove ${name}`,
  repeats: "Repeats",
  startDate: "Start date",
  timing: "Billing timing",
  timings: { advance: "Billed in advance", arrears: "Billed in arrears" },
  units: {
    once: "once",
    monthly: "month",
    quarterly: "quarter",
    yearly: "year",
  },
  wholePhase: "Whole phase",
};

const BillingScheduleExample = () => {
  const [value, setValue] = React.useState<BillingScheduleValue>({
    startDate: new Date(2027, 0, 1),
    duration: 3,
    items: products.slice(0, 2),
  });

  return (
    <BillingSchedule
      className="not-prose max-w-140!"
      currency="USD"
      defaultMinimum={3500}
      labels={labels}
      onChange={setValue}
      phase="Community launch"
      products={products}
      title="Create a billing schedule"
      value={value}
    />
  );
};

export default BillingScheduleExample;
