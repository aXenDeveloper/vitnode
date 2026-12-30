import { JsonDiff } from "@vitnode/core/components/ui/json-diff";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"after.email.enabled":boolean;"after.retries":number}

const before={email:{enabled:false},retries:3}
const after=(v:Values)=>({email:{enabled:v["after.email.enabled"]},retries:v["after.retries"]})
const labels={before:"Saved",after:"Draft",empty:"No changes"}

export default definePlayground<Values>({
initial:{"after.email.enabled":true,"after.retries":3},
controls:{"after.email.enabled":{kind:"boolean"},"after.retries":{kind:"number",min:0,max:10,step:1}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><JsonDiff before={before} after={after(v)} labels={labels}/></div>),
code:v=>({name:"JsonDiff",props:{before:{expression:JSON.stringify(before)},after:{expression:JSON.stringify(after(v))},labels:{expression:"labels"}}})
});
