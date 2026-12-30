import { ActivityFeed } from "@vitnode/core/components/ui/activity-feed";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{"items.0.text":string;hasMore:boolean}

const events=(v:Values)=>[{id:12,text:v["items.0.text"]},{id:11,text:"Sam published the release notes."}]

export default definePlayground<Values>({
initial:{"items.0.text":"Ada pinned the release notes.",hasMore:false},
controls:{"items.0.text":{kind:"text"},hasMore:{kind:"boolean"}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><ActivityFeed aria-label="Recent activity" items={events(v)} hasMore={v.hasMore} getKey={event=>event.id} renderItem={event=><article className="rounded-lg border p-3">{event.text}</article>}/></div>),
code:v=>({name:"ActivityFeed",props:{"aria-label":"Recent activity",items:{expression:JSON.stringify(events(v))},hasMore:v.hasMore,getKey:{expression:"event => event.id"},renderItem:{expression:"event => <article className='rounded-lg border p-3'>{event.text}</article>"}}})
});
