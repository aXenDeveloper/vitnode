import { SuggestedEdits } from "@vitnode/core/components/ui/suggested-edits";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{original:string;result:string;value:"original"|"result"}

export default definePlayground<Values>({
initial:{original:"Learn about our new editor",result:"Try our new editor",value:"original"},
controls:{original:{kind:"text"},result:{kind:"text"},value:{kind:"select",options:["original","result"]}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><SuggestedEdits {...v} label="Review the headline" originalLabel="Original" resultLabel="Suggestion" onValueChange={value=>set({value})}/><output>{v[v.value]}</output></div>),
code:v=>({name:"SuggestedEdits",props:{...v,label:"Review the headline",originalLabel:"Original",resultLabel:"Suggestion",onValueChange:{expression:"setChoice"}}})
});
