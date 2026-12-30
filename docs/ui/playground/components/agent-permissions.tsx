import { AgentPermissions } from "@vitnode/core/components/ui/agent-permissions";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{checked:boolean;disabled:boolean}

const labels={granted:"Read access granted",ungranted:"No grant from this role"}

export default definePlayground<Values>({
initial:{checked:false,disabled:false},
controls:{checked:{kind:"boolean"},disabled:{kind:"boolean"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><AgentPermissions {...v} aria-label="Allow the agent to read articles" labels={labels} onCheckedChange={checked=>set({checked})}/></div>),
code:v=>({name:"AgentPermissions",props:{checked:{expression:String(v.checked)},disabled:v.disabled,"aria-label":"Allow the agent to read articles",labels:{expression:"labels"},onCheckedChange:{expression:"setAllowed"}}})
});
