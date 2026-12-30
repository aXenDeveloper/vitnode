import { Export } from "@vitnode/core/components/ui/export";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{children:string;size:"xs"|"sm"|"default"|"lg";disabled:boolean}

const csv = {fileName:"articles.csv", rows:[{title:"Release notes",views:42}], columns:[{header:"Article",value:(row:{title:string;views:number})=>row.title},{header:"Views",value:(row:{title:string;views:number})=>row.views}]}
const error={title:"Export failed",description:"Try downloading again."}

export default definePlayground<Values>({
initial:{children:"Export articles",size:"default",disabled:false},
controls:{children:{kind:"text"},size:{kind:"select",options:["xs","sm","default","lg"]},disabled:{kind:"boolean"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><Export {...v} csv={csv} error={error}/></div>),
code:v=>({name:"Export",props:{size:v.size,disabled:v.disabled,csv:{expression:"csv"},error:{expression:"error"}},children:[v.children]})
});
