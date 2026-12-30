import { KanbanBoard } from "@vitnode/core/components/ui/kanban-board";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{disabled:boolean;"items.0.title":string;stage:string}

const columns=[{id:"draft",label:"Draft"},{id:"review",label:"Review"}]
const cards=(v:Values)=>[{id:1,title:v["items.0.title"],stage:v.stage}]

export default definePlayground<Values>({
initial:{disabled:false,"items.0.title":"Release notes",stage:"draft"},
controls:{disabled:{kind:"boolean"},"items.0.title":{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><KanbanBoard label="Editorial board" disabled={v.disabled} columns={columns} items={cards(v)} getColumn={card=>card.stage} getKey={card=>card.id} renderCard={card=>card.title} onMove={(_,stage)=>set({stage})}/></div>),
code:v=>({name:"KanbanBoard",props:{label:"Editorial board",disabled:v.disabled,columns:{expression:"columns"},items:{expression:JSON.stringify(cards(v))},getColumn:{expression:"card => card.stage"},getKey:{expression:"card => card.id"},renderCard:{expression:"card => card.title"},onMove:{expression:"moveCard"}}})
});
