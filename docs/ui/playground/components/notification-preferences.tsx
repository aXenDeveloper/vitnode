import { NotificationPreferences, NotificationPreferenceChannel } from "@vitnode/core/components/ui/notification-preferences";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{label:string;"Email.disabled":boolean;inApp:boolean;email:boolean}

export default definePlayground<Values>({
initial:{label:"Replies to my posts","Email.disabled":false,inApp:true,email:false},
controls:{label:{kind:"text"},"Email.disabled":{kind:"boolean"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><strong>{v.label}</strong><NotificationPreferences label={v.label}><NotificationPreferenceChannel label="In app" checked={v.inApp} onCheckedChange={inApp=>set({inApp})}/><NotificationPreferenceChannel label="Email" disabled={v["Email.disabled"]} checked={v.email} onCheckedChange={email=>set({email})}/></NotificationPreferences></div>),
code:v=>({name:"NotificationPreferences",props:{label:v.label},children:[{name:"NotificationPreferenceChannel",props:{label:"In app",checked:{expression:String(v.inApp)},onCheckedChange:{expression:"setInApp"}}},{name:"NotificationPreferenceChannel",props:{label:"Email",disabled:v["Email.disabled"],checked:{expression:String(v.email)},onCheckedChange:{expression:"setEmail"}}}]})
});
