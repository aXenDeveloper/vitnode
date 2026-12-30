import {Button} from "@vitnode/core/components/ui/button"
import { TwoStepSetup } from "@vitnode/core/components/ui/two-step-setup";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{completedLabel:string;"steps.1":string;step:1|2}

export default definePlayground<Values>({
initial:{completedLabel:"Complete","steps.1":"Save recovery codes",step:1},
controls:{completedLabel:{kind:"text"},"steps.1":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><TwoStepSetup completedLabel={v.completedLabel} label="Account protection" steps={["Connect authenticator",v["steps.1"]]} step={v.step}/><Button className="self-start" onClick={()=>set({step:v.step===1?2:1})}>{v.step===1?"Preview second step":"Back"}</Button></div>),
code:v=>({name:"TwoStepSetup",props:{completedLabel:v.completedLabel,label:"Account protection",steps:{expression:JSON.stringify(["Connect authenticator",v["steps.1"]])},step:v.step}})
});
