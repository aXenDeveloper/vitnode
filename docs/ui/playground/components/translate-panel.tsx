import { TranslatePanel } from "@vitnode/core/components/ui/translate-panel";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{defaultExpanded:boolean;children:string}

const source={locale:"pl",label:"Polish",preview:"Witamy!",content:<p>Witamy w naszej społeczności!</p>}
const target={locale:"en",label:"English"}

export default definePlayground<Values>({
initial:{defaultExpanded:true,children:"Welcome to our community!"},
controls:{defaultExpanded:{kind:"boolean"},children:{kind:"text"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><TranslatePanel key={String(v.defaultExpanded)} defaultExpanded={v.defaultExpanded} source={source} target={target} showSourceLabel="Show original" hideSourceLabel="Hide original"><p>{v.children}</p></TranslatePanel></div>),
code:v=>({name:"TranslatePanel",props:{defaultExpanded:{expression:String(v.defaultExpanded)},source:{expression:"source"},target:{expression:"target"},showSourceLabel:"Show original",hideSourceLabel:"Hide original"},children:[{name:"p",children:[v.children]}]})
});
