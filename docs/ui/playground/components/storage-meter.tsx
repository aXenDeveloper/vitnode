import { StorageMeter } from "@vitnode/core/components/ui/storage-meter";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{usedBytes:number;limitBytes:number;hideLabel:boolean}

export default definePlayground<Values>({
initial:{usedBytes:402653184,limitBytes:536870912,hideLabel:false},
controls:{usedBytes:{kind:"number",min:0,max:2147483648,step:1048576},limitBytes:{kind:"number",min:0,max:2147483648,step:1048576},hideLabel:{kind:"boolean"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><StorageMeter {...v} label="My uploads"/></div>),
code:v=>({name:"StorageMeter",props:{...v,label:"My uploads"}})
});
