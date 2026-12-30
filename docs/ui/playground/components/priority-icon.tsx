import { PriorityIcon } from "@vitnode/core/components/ui/priority-icon";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{priority:number}

const label=(n:number)=>n>0?"High priority":n<0?"Low priority":"Normal priority"

export default definePlayground<Values>({
initial:{priority:0},
controls:{priority:{kind:"number",min:-5,max:5,step:1}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><span className="flex items-center gap-2"><PriorityIcon priority={v.priority} label={label(v.priority)}/> Rebuild the index</span></div>),
code:v=>({name:"PriorityIcon",props:{priority:v.priority,label:label(v.priority)}})
});
