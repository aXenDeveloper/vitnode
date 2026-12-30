import {Input} from "@vitnode/core/components/ui/input"
import { FilterBuilder } from "@vitnode/core/components/ui/filter-builder";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"fields.0.label":string;"fields.1.label":string;filters:Record<string,string[]>}

const fields=(v:Values)=>[{id:"title",label:v["fields.0.label"]},{id:"author",label:v["fields.1.label"]}]

export default definePlayground<Values>({
initial:{"fields.0.label":"Title","fields.1.label":"Author",filters:{title:[]}},
controls:{"fields.0.label":{kind:"text"},"fields.1.label":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><FilterBuilder fields={fields(v)} value={v.filters} onChange={filters=>set({filters})} renderEditor={({field,values,onChange})=><label className="grid gap-1 text-sm">{field.label}<Input value={values[0]??""} onChange={e=>onChange([e.target.value])}/></label>}/> <output className="text-muted-foreground text-sm wrap-anywhere">{JSON.stringify(v.filters)}</output></div>),
code:v=>({name:"FilterBuilder",props:{fields:{expression:JSON.stringify(fields(v))}, value:{expression:JSON.stringify(v.filters)},onChange:{expression:"setFilters"},renderEditor:{expression:"renderEditor"}}})
});
