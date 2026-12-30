import { UsageMeter } from "@vitnode/core/components/ui/usage-meter";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{value:number;limit:number;tone:"normal"|"warning"|"critical"}

const reading=(v:Values)=>v.limit===0?"Uploads disabled":v.value+" of "+v.limit+" uploads used"

export default definePlayground<Values>({
initial:{value:80,limit:100,tone:"warning"},
controls:{value:{kind:"number",min:0,max:200,step:1},limit:{kind:"number",min:0,max:200,step:1},tone:{kind:"select",options:["normal","warning","critical"]}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><UsageMeter {...v} label="Monthly uploads" valueText={reading(v)} description="Resets on April 1."/></div>),
code:v=>({name:"UsageMeter",props:{...v,label:"Monthly uploads",valueText:reading(v),description:"Resets on April 1."}})
});
