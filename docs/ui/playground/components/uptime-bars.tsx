import { UptimeBars } from "@vitnode/core/components/ui/uptime-bars";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{label:string;"samples.2.status":"up"|"degraded"|"down"|"unknown"}

const results={up:"Responded in 84 ms",degraded:"Responded in 2 s",down:"Timed out",unknown:"No data"}
const checks=(v:Values)=>(["up","degraded",v["samples.2.status"]] as const).map((status,index)=>({checkedAt:Date.UTC(2026,2,10,9,index*5),status,label:results[status]}))

export default definePlayground<Values>({
initial:{label:"Scheduler checks","samples.2.status":"down"},
controls:{label:{kind:"text"},"samples.2.status":{kind:"select",options:["up","degraded","down","unknown"]}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><UptimeBars label={v.label} samples={checks(v)}/></div>),
code:v=>({name:"UptimeBars",props:{label:v.label,samples:{expression:JSON.stringify(checks(v))}}})
});
