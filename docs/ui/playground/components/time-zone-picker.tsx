import { TimeZonePicker } from "@vitnode/core/components/ui/time-zone-picker";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{value:string;disabled:boolean}

const zones=["Europe/Warsaw","Europe/London","America/New_York"]

export default definePlayground<Values>({
initial:{value:"Europe/Warsaw",disabled:false},
controls:{value:{kind:"select",options:["Europe/Warsaw","Europe/London","America/New_York"]},disabled:{kind:"boolean"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><TimeZonePicker {...v} aria-label="Notification time zone" zones={zones} at={new Date("2026-01-15T12:00:00Z")} onChange={value=>set({value})}/><output>{v.value}</output></div>),
code:v=>({name:"TimeZonePicker",props:{...v,"aria-label":"Notification time zone",zones:{expression:JSON.stringify(zones)},at:{expression:'new Date("2026-01-15T12:00:00Z")'},onChange:{expression:"setZone"}}})
});
