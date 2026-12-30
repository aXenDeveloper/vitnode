import { ToolCatalog } from "@vitnode/core/components/ui/tool-catalog";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"tools.0.name":string;"tools.0.inputs.0.required":boolean;"labels.search":string}

const tools=(v:Values)=>[{name:v["tools.0.name"],description:"Read an article",inputs:[{name:"articleId",required:v["tools.0.inputs.0.required"]}]},{name:"list_categories",description:"List categories",inputs:[]}]
const labels=(v:Values)=>({search:v["labels.search"],empty:"No tools available",noMatches:"No matching tools",noInputs:"No inputs",required:"Required"})

export default definePlayground<Values>({
initial:{"tools.0.name":"read_article","tools.0.inputs.0.required":true,"labels.search":"Search tools"},
controls:{"tools.0.name":{kind:"text"},"tools.0.inputs.0.required":{kind:"boolean"},"labels.search":{kind:"text"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><ToolCatalog tools={tools(v)} labels={labels(v)}/></div>),
code:v=>({name:"ToolCatalog",props:{tools:{expression:JSON.stringify(tools(v))},labels:{expression:JSON.stringify(labels(v))}}})
});
