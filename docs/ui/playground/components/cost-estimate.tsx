import { CostEstimate } from "@vitnode/core/components/ui/cost-estimate";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{amount:number;currency:"USD"|"PLN"|"EUR";locale:"en-US"|"pl-PL"|"de-DE"}

export default definePlayground<Values>({
initial:{amount:0.005,currency:"USD",locale:"en-US"},
controls:{amount:{kind:"number",min:0,max:100,step:0.001},currency:{kind:"select",options:["USD","PLN","EUR"]},locale:{kind:"select",options:["en-US","pl-PL","de-DE"]}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><CostEstimate {...v} label="Estimated input cost" unavailable="No rate available" description="Excludes output tokens."/></div>),
code:v=>({name:"CostEstimate",props:{...v,label:"Estimated input cost",unavailable:"No rate available",description:"Excludes output tokens."}})
});
