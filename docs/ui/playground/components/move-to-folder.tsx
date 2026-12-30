import { MoveToFolder } from "@vitnode/core/components/ui/move-to-folder";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{currentId:"general"|"help"|"ideas";"labels.search":string;value:string}

const folders=[{id:"general",name:"General",path:["Community"]},{id:"help",name:"Help",path:["Support"]},{id:"ideas",name:"Ideas",path:["Community"]}]
const destination=(v:Values)=>v.currentId===v.value?"":v.value
const labels=(v:Values)=>({current:"Current forum",empty:"No matching forums",legend:"Move topic to",search:v["labels.search"]})

export default definePlayground<Values>({
initial:{currentId:"general","labels.search":"Search forums",value:""},
controls:{currentId:{kind:"select",options:["general","help","ideas"]},"labels.search":{kind:"text"}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><MoveToFolder key={v.currentId} currentId={v.currentId} folders={folders} labels={labels(v)} value={destination(v)} onValueChange={value=>set({value})}/><output>{destination(v)}</output></div>),
code:v=>({name:"MoveToFolder",props:{currentId:v.currentId,folders:{expression:"folders"},labels:{expression:JSON.stringify(labels(v))},value:destination(v),onValueChange:{expression:"setDestination"}}})
});
