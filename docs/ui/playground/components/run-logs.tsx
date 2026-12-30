import { RunLogs } from "@vitnode/core/components/ui/run-logs";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"labels.title":string;"entries.1.isError":boolean}

const labels=(v:Values)=>({title:v["labels.title"],search:"Search logs",errorsOnly:"Errors only",empty:"No entries yet",noMatches:"No matching entries"})
const entries=(v:Values)=>[{id:1,timestamp:"09:00",source:"parser",message:"Read 25 rows",status:"OK",isError:false},{id:2,timestamp:"09:01",source:"writer",message:v["entries.1.isError"]?"Missing title":"Wrote 25 rows",status:v["entries.1.isError"]?"Failed":"OK",isError:v["entries.1.isError"]}]

export default definePlayground<Values>({
initial:{"labels.title":"Import run","entries.1.isError":true},
controls:{"labels.title":{kind:"text"},"entries.1.isError":{kind:"boolean"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><RunLogs labels={labels(v)} entries={entries(v)}/></div>),
code:v=>({name:"RunLogs",props:{labels:{expression:JSON.stringify(labels(v))},entries:{expression:JSON.stringify(entries(v))}}})
});
