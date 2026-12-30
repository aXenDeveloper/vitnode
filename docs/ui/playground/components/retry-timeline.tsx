import { RetryTimeline } from "@vitnode/core/components/ui/retry-timeline";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"job.status":"pending"|"processing"|"failed"|"completed"|"cancelled";"job.attempts":number;"job.lastError":string}

const labels={attempts:"Attempts",createdAt:"Queued",availableAt:"Available again",started:"Started",finished:"Finished",lastError:"Last error"}
const job=(v:Values)=>({status:v["job.status"],attempts:v["job.attempts"],maxAttempts:3,createdAt:"2026-03-10T09:00:00Z",availableAt:"2026-03-10T09:05:00Z",reservedAt:"2026-03-10T09:05:01Z",completedAt:"2026-03-10T09:05:30Z",lastError:v["job.status"]==="completed"?null:v["job.lastError"]})

export default definePlayground<Values>({
initial:{"job.status":"pending","job.attempts":1,"job.lastError":"The mail service timed out."},
controls:{"job.status":{kind:"select",options:["pending","processing","failed","completed","cancelled"]},"job.attempts":{kind:"number",min:1,max:3,step:1},"job.lastError":{kind:"text"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><RetryTimeline job={job(v)} labels={labels}/></div>),
code:v=>({name:"RetryTimeline",props:{job:{expression:JSON.stringify(job(v))},labels:{expression:"labels"}}})
});
