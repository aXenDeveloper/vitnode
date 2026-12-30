import { AiSummary } from "@vitnode/core/components/ui/ai-summary";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{title:string;defaultOpen:boolean;"sections.0.title":string}

const sections=(v:Values)=>[{id:"decisions",title:v["sections.0.title"],items:[{id:"launch",text:"Publish the release notes on Monday.",sources:<a className="underline" href="#sample-decision">Read Ada’s comment</a>}]}]

export default definePlayground<Values>({
initial:{title:"Release discussion",defaultOpen:true,"sections.0.title":"Decisions"},
controls:{title:{kind:"text"},defaultOpen:{kind:"boolean"},"sections.0.title":{kind:"text"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><AiSummary key={String(v.defaultOpen)} title={v.title} defaultOpen={v.defaultOpen} emptyState="No summary yet." sections={sections(v)}/><p className="text-sm" id="sample-decision">Ada agreed to publish the notes on Monday.</p></div>),
code:v=>({name:"AiSummary",props:{title:v.title,defaultOpen:{expression:String(v.defaultOpen)},emptyState:"No summary yet.",sections:{expression:`[{ id: "decisions", title: ${JSON.stringify(v["sections.0.title"])}, items }]`}}})
});
