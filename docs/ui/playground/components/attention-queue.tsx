import {Button} from "@vitnode/core/components/ui/button"
import { AttentionQueue } from "@vitnode/core/components/ui/attention-queue";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{label:string;empty:string;busy:boolean;reviewed:number}

const posts=[{id:10,title:"Welcome guide"},{id:11,title:"Release notes"}]

export default definePlayground<Values>({
initial:{label:"Pending posts",empty:"All posts reviewed.",busy:false,reviewed:0},
controls:{label:{kind:"text"},empty:{kind:"text"},busy:{kind:"boolean"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><AttentionQueue label={v.label} empty={v.empty} busy={v.busy} items={posts.slice(v.reviewed)} renderItem={post=>post.title} action={post=><Button size="sm" disabled={v.busy} onClick={()=>set({reviewed:v.reviewed+1})}>Review {post.title}</Button>}/></div>),
code:v=>({name:"AttentionQueue",props:{label:v.label,empty:v.empty,busy:v.busy,items:{expression:JSON.stringify(posts.slice(v.reviewed))},renderItem:{expression:"post => post.title"},action:{expression:"reviewAction"}}})
});
