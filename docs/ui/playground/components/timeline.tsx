import { Timeline, TimelineItem } from "@vitnode/core/components/ui/timeline";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"TimelineItem.children":string;"aria-label":string}

export default definePlayground<Values>({
initial:{"TimelineItem.children":"Published","aria-label":"Article history"},
controls:{"TimelineItem.children":{kind:"text"},"aria-label":{kind:"text"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><Timeline aria-label={v["aria-label"]}><TimelineItem>March 12 · {v["TimelineItem.children"]}</TimelineItem><TimelineItem>March 10 · Draft created</TimelineItem></Timeline></div>),
code:v=>({name:"Timeline",props:{"aria-label":v["aria-label"]},children:[{name:"TimelineItem",children:["March 12 · "+v["TimelineItem.children"]]},{name:"TimelineItem",children:["March 10 · Draft created"]}]})
});
