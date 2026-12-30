import {useRef,useLayoutEffect} from "react"
import { ScrollSpyToc } from "@vitnode/core/components/ui/scroll-spy-toc";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{activeId:"install"|"verify"|"publish"}

const headings=[{id:"install",level:2,title:"Install"},{id:"verify",level:3,title:"Verify the installation"},{id:"publish",level:2,title:"Publish"}] as const
const steps=["Add your plugin to the app configuration.","Open the plugin page in the demo.","Build the plugin and publish the package."]
function Reader({active,onActive}:{active:Values["activeId"];onActive:(id:Values["activeId"])=>void}){
const ref=useRef<HTMLDivElement>(null)
useLayoutEffect(()=>{const el=ref.current;if(el&&Math.floor((el.scrollTop+1)/el.clientHeight)!==headings.findIndex(h=>h.id===active)) el.scrollTop=headings.findIndex(h=>h.id===active)*el.clientHeight},[active])
return <div className="grid gap-4 sm:grid-cols-2"><nav aria-label="Preview sections"><ScrollSpyToc headings={headings} activeId={active} onNavigate={(e,id)=>{e.preventDefault();const heading=headings.find(h=>h.id===id);if(heading)onActive(heading.id)}}/></nav>
<div className="h-44 overflow-y-auto overscroll-contain rounded-md border" tabIndex={0} role="region" aria-label="Sample article" ref={ref} onScroll={e=>{const el=e.currentTarget;const heading=headings.at(Math.floor((el.scrollTop+1)/el.clientHeight));if(heading)onActive(heading.id)}}>{headings.map((h,i)=><section key={h.id} className="h-full p-3 text-sm"><strong>{h.title}</strong><p className="mt-2">{steps[i]}</p></section>)}</div></div>}

export default definePlayground<Values>({
initial:{activeId:"install"},
controls:{activeId:{kind:"select",options:["install","verify","publish"]}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><Reader active={v.activeId} onActive={activeId=>set({activeId})}/></div>),
code:v=>({name:"ScrollSpyToc",props:{activeId:v.activeId,headings:{expression:"headings"},onNavigate:{expression:"navigate"}}})
});
