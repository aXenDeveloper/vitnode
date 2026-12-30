import { SettingsRow } from "@vitnode/core/components/ui/settings-row";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{label:string;description:string;stacked:boolean}

export default definePlayground<Values>({
initial:{label:"Weekly digest",description:"Receive a summary of new replies every Monday.",stacked:false},
controls:{label:{kind:"text"},description:{kind:"text"},stacked:{kind:"boolean"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><ul><SettingsRow {...v}>{props=><input {...props} type="checkbox"/>}</SettingsRow></ul></div>),
code:v=>({name:"SettingsRow",props:{...v},children:['{props => <input {...props} type="checkbox" />}']})
});
