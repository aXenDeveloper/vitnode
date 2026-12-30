import { TreeView } from "@vitnode/core/components/ui/tree-view";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{defaultExpanded:boolean;multiple:boolean;ids:string[]}

const items=[{id:"community",label:"Community",children:[{id:"help",label:"Help"},{id:"ideas",label:"Ideas"}]}]
const selection=(v:Values)=>v.multiple?v.ids:v.ids.slice(-1)

export default definePlayground<Values>({
initial:{defaultExpanded:false,multiple:false,ids:[]},
controls:{defaultExpanded:{kind:"boolean"},multiple:{kind:"boolean"}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><TreeView key={String(v.defaultExpanded)} aria-label="Forums" items={items} multiple={v.multiple} defaultExpanded={v.defaultExpanded} selectedIds={selection(v)} onSelect={id=>set({ids:v.multiple ? v.ids.includes(id)?v.ids.filter(item=>item!==id):[...v.ids,id]:[id]})}/><output>{selection(v).join(", ")}</output></div>),
code:v=>({name:"TreeView",props:{"aria-label":"Forums",items:{expression:"items"},multiple:v.multiple,defaultExpanded:v.defaultExpanded,selectedIds:{expression:JSON.stringify(selection(v))},onSelect:{expression:"selectForum"}}})
});
