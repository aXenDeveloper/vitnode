import { PermissionMatrix } from "@vitnode/core/components/ui/permission-matrix";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{label:string;"columns.1.label":string;edit:boolean}

const rows=[{key:"read",label:"Read"},{key:"edit",label:"Edit"}]

export default definePlayground<Values>({
initial:{label:"Article permissions","columns.1.label":"Moderator",edit:false},
controls:{label:{kind:"text"},"columns.1.label":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><PermissionMatrix label={v.label} rows={rows} columns={[{id:"guest",label:"Guest",granted:new Set(["read"])},{id:"mod",label:v["columns.1.label"],granted:new Set(v.edit?["read","edit"]:["read"]),locked:new Set(["read"]),onChange:(_,edit)=>set({edit})}]}/></div>),
code:v=>({name:"PermissionMatrix",props:{label:v.label,rows:{expression:"rows"},columns:{expression:`[
  { id: "guest", label: "Guest", granted: new Set(["read"]) },
  {
    id: "mod",
    label: ${JSON.stringify(v["columns.1.label"])},
    granted: new Set(${v.edit?'["read", "edit"]':'["read"]'}),
    locked: new Set(["read"]),
    onChange: updateGrant,
  },
]`}}})
});
