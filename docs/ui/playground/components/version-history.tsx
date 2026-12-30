import { VersionHistory } from "@vitnode/core/components/ui/version-history";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"entries.0.status":string;"entries.1.metadata":string;version:number}

export default definePlayground<Values>({
initial:{"entries.0.status":"Published","entries.1.metadata":"First draft",version:1},
controls:{"entries.0.status":{kind:"text"},"entries.1.metadata":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><VersionHistory currentId={v.version} entries={[{id:2,label:"Version 2",status:v["entries.0.status"],link:<a href="#v2" onClick={e=>{e.preventDefault();set({version:2})}}/>},{id:1,label:"Version 1",metadata:v["entries.1.metadata"],link:<a href="#v1" onClick={e=>{e.preventDefault();set({version:1})}}/>}]}/><output>{v.version===1?"Draft policy":"Published policy"}</output></div>),
code:v=>({name:"VersionHistory",props:{currentId:v.version,entries:{expression:`[
  { id: 2, label: "Version 2", status: ${JSON.stringify(v["entries.0.status"])}, link: <a href="#v2" /> },
  { id: 1, label: "Version 1", metadata: ${JSON.stringify(v["entries.1.metadata"])}, link: <a href="#v1" /> },
]`}}})
});
