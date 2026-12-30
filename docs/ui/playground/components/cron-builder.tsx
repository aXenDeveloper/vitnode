import {IntlProvider,useLocale,useMessages} from "use-intl"
import { CronBuilder } from "@vitnode/core/components/ui/cron-builder";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{defaultFrequency:"interval"|"hourly"|"daily"|"weekdays"|"weekly"|"monthly"}

// The docs route loads public messages without the AdminCP catalog.
const builder={"title":"Cron builder","help":"Preview a schedule in server time. Copy the expression into your plugin to use it.","frequency":"Repeat","options":{"interval":"Every few minutes","hourly":"Hourly","daily":"Daily","weekdays":"Monday to Friday","weekly":"Weekly","monthly":"Monthly"},"interval":"Interval (minutes)","hour":"Hour","minute":"Minute","day":"Day of month","weekday":"Day of week","expression":"Cron expression","short_month":"Months without this day are skipped."}
function Schedule({frequency}:{frequency:Values["defaultFrequency"]}){
const messages=useMessages()
return <IntlProvider locale={useLocale()} messages={{...messages,admin:{advanced:{cron:{builder}}}}}><CronBuilder key={frequency} defaultFrequency={frequency}/></IntlProvider>
}

export default definePlayground<Values>({
initial:{defaultFrequency:"weekly"},
controls:{defaultFrequency:{kind:"select",options:["interval","hourly","daily","weekdays","weekly","monthly"]}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><Schedule frequency={v.defaultFrequency}/></div>),
code:v=>({name:"CronBuilder",props:{defaultFrequency:v.defaultFrequency,onValueChange:{expression:"setExpression"}}})
});
