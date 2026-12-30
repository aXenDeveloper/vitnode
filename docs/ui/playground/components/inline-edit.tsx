import { InlineEdit } from "@vitnode/core/components/ui/inline-edit";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{value:string;readOnly:boolean;minLength:number}

export default definePlayground<Values>({
initial:{value:"Release notes",readOnly:false,minLength:3},
controls:{value:{kind:"text"},readOnly:{kind:"boolean"},minLength:{kind:"number",min:1,max:30,step:1}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><InlineEdit {...v} label="Edit article title" onSave={value=>{set({value});return true}}/></div>),
code:v=>({name:"InlineEdit",props:{...v,label:"Edit article title",onSave:{expression:"saveTitle"}}})
});
