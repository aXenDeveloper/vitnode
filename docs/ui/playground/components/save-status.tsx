import { SaveStatus } from "@vitnode/core/components/ui/save-status";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{state:"draft"|"saving"|"saved"|"failed";hint:string}

const messages = {draft:"Unsaved changes",saving:"Saving…",saved:"Draft saved",failed:"Save failed"}

export default definePlayground<Values>({
initial:{state:"saved",hint:"Only editors can see this draft."},
controls:{state:{kind:"select",options:["draft","saving","saved","failed"]},hint:{kind:"text"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><SaveStatus {...v}>{messages[v.state]}</SaveStatus></div>),
code:v=>({name:"SaveStatus",props:{...v},children:[messages[v.state]]})
});
