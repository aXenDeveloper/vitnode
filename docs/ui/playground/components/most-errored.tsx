import { MostErrored } from "@vitnode/core/components/ui/most-errored";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{title:string;limit:number}

const sources=["mailer","indexer","mailer","uploads","mailer","indexer"]

export default definePlayground<Values>({
initial:{title:"Errors in the last hour",limit:2},
controls:{title:{kind:"text"},limit:{kind:"number",min:1,max:3,step:1}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><MostErrored {...v} sources={sources}/></div>),
code:v=>({name:"MostErrored",props:{...v,sources:{expression:JSON.stringify(sources)}}})
});
