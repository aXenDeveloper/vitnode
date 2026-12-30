import { TokenBudget } from "@vitnode/core/components/ui/token-budget";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{value:number;limit:number;label:string}

export default definePlayground<Values>({
initial:{value:3072,limit:4096,label:"Input tokens"},
controls:{value:{kind:"number",min:0,max:65536,step:1},limit:{kind:"number",min:1,max:65536,step:1},label:{kind:"text"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><TokenBudget {...v}/></div>),
code:v=>({name:"TokenBudget",props:{...v}})
});
