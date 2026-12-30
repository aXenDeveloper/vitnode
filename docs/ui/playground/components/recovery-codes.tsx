import { RecoveryCodes } from "@vitnode/core/components/ui/recovery-codes";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{savedLabel:string;doneLabel:string;done:boolean}

const codes=["DEMO-ONLY-01","DEMO-ONLY-02"]

export default definePlayground<Values>({
initial:{savedLabel:"I saved my codes",doneLabel:"Done",done:false},
controls:{savedLabel:{kind:"text"},doneLabel:{kind:"text"}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere">{v.done?<p>Setup complete. Use Reset to try again.</p>:<RecoveryCodes savedLabel={v.savedLabel} doneLabel={v.doneLabel} listLabel="Sample recovery codes" codes={codes} onDone={()=>set({done:true})}/>}</div>),
code:v=>({name:"RecoveryCodes",props:{savedLabel:v.savedLabel,doneLabel:v.doneLabel,listLabel:"Sample recovery codes",codes:{expression:"codes"},onDone:{expression:"close"}}})
});
