import { SubscriptionManager } from "@vitnode/core/components/ui/subscription-manager";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"items.0.name":string;"items.0.outcome":string;now:"2026-03-01"|"2026-03-08"|"2026-03-16"|"2026-03-30"}

const plans=(v:Values)=>[{id:"supporter",name:v["items.0.name"],badge:"Active",startsAt:"2026-03-01T00:00:00Z",endsAt:"2026-03-31T00:00:00Z",schedule:"Expires March 31 at 00:00 UTC",outcome:v["items.0.outcome"]}]

export default definePlayground<Values>({
initial:{"items.0.name":"Supporter","items.0.outcome":"Your account returns to the Member role.",now:"2026-03-16"},
controls:{"items.0.name":{kind:"text"},"items.0.outcome":{kind:"text"},now:{kind:"select",options:["2026-03-01","2026-03-08","2026-03-16","2026-03-30"]}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><SubscriptionManager items={plans(v)} now={new Date(v.now)} empty="No active plans"/></div>),
code:v=>({name:"SubscriptionManager",props:{items:{expression:JSON.stringify(plans(v))},now:{expression:"new Date("+JSON.stringify(v.now)+")"},empty:"No active plans"}})
});
