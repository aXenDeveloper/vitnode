import {Button} from "@vitnode/core/components/ui/button"
import { SignedInDevices } from "@vitnode/core/components/ui/signed-in-devices";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"labels.activeNow":string;"labels.expires":string;removed:boolean}

const devices=[{publicId:"desk",deviceType:"desktop",name:"Desktop",isCurrent:true,ipAddress:"192.0.2.1",activity:"Now",expires:"Friday"},{publicId:"phone",deviceType:"mobile",name:"Phone",isCurrent:false,ipAddress:"192.0.2.2",activity:"Yesterday",expires:"Thursday"}] as const
const labels=(v:Values)=>({activeNow:v["labels.activeNow"],expires:v["labels.expires"],ipAddress:"IP address",lastActive:"Last active"})

export default definePlayground<Values>({
initial:{"labels.activeNow":"This device","labels.expires":"Expires",removed:false},
controls:{"labels.activeNow":{kind:"text"},"labels.expires":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><SignedInDevices devices={devices.slice(0,v.removed?1:2)} labels={labels(v)} renderName={d=>d.name} renderExpiry={d=>d.expires} renderLastActive={d=>d.activity} renderAction={(_,nameId)=><Button size="sm" aria-describedby={nameId} onClick={()=>set({removed:true})}>Remove from preview</Button>}/></div>),
code:v=>({name:"SignedInDevices",props:{devices:{expression:v.removed?"devices.slice(0, 1)":"devices"},labels:{expression:JSON.stringify(labels(v))},renderName:{expression:"d => d.name"},renderExpiry:{expression:"d => d.expires"},renderLastActive:{expression:"d => d.activity"},renderAction:{expression:"removeAction"}}})
});
