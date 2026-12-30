import { SpendBreakdown } from "@vitnode/core/components/ui/spend-breakdown";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"items.0.value":number;"items.1.value":number}

const formatter=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"})
const costs=(v:Values)=>[{label:"Summaries",value:v["items.0.value"]},{label:"Translations",value:v["items.1.value"]}]

export default definePlayground<Values>({
initial:{"items.0.value":9,"items.1.value":3},
controls:{"items.0.value":{kind:"number",min:0,max:500,step:0.5},"items.1.value":{kind:"number",min:0,max:500,step:0.5}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><SpendBreakdown title="March AI spending" caption="Cost by feature" emptyLabel="No usage recorded" formatter={formatter} items={costs(v)}/></div>),
code:v=>({name:"SpendBreakdown",props:{title:"March AI spending",caption:"Cost by feature",emptyLabel:"No usage recorded",formatter:{expression:"formatter"},items:{expression:JSON.stringify(costs(v))}}})
});
