import { StackTrace } from "@vitnode/core/components/ui/stack-trace";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{framesLabel:string;rawLabel:string}

const trace=["Error: Missing title","    at parseRow (/app/import.js:12:8)","    at run (/app/job.js:24:3)"].join("\n")

export default definePlayground<Values>({
initial:{framesLabel:"Frames",rawLabel:"Full log"},
controls:{framesLabel:{kind:"text"},rawLabel:{kind:"text"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><StackTrace {...v} value={trace}/></div>),
code:v=>({name:"StackTrace",props:{...v,value:{expression:JSON.stringify(trace)}}})
});
