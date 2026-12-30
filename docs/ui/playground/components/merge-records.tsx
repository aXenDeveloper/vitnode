import { MergeRecords } from "@vitnode/core/components/ui/merge-records";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"source.name":string;"target.name":string;"fields.0.source":"Polish"|"English"|"German"}

const records=(v:Values)=>({source:{label:"Duplicate",name:v["source.name"]},target:{label:"Keep",name:v["target.name"]},fields:[{id:"language",label:"Language",source:v["fields.0.source"],target:"English",different:v["fields.0.source"]!=="English"},{id:"role",label:"Role",source:"Member",target:"Member"}]})

export default definePlayground<Values>({
initial:{"source.name":"Ada L.","target.name":"Ada Lovelace","fields.0.source":"Polish"},
controls:{"source.name":{kind:"text"},"target.name":{kind:"text"},"fields.0.source":{kind:"select",options:["Polish","English","German"]}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><MergeRecords {...records(v)}/></div>),
code:v=>({name:"MergeRecords",props:{source:{expression:JSON.stringify(records(v).source)},target:{expression:JSON.stringify(records(v).target)},fields:{expression:JSON.stringify(records(v).fields)}}})
});
