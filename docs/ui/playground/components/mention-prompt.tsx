import { MentionPrompt } from "@vitnode/core/components/ui/mention-prompt";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{placeholder:string;emptyLabel:string;prompt:string;submitted:string}

const suggestions=[{trigger:"@",label:"Ada"},{trigger:"/",label:"Summarize",keywords:"brief"}] as const

export default definePlayground<Values>({
initial:{placeholder:"Type @Ad or /brief",emptyLabel:"No suggestions",prompt:"",submitted:""},
controls:{placeholder:{kind:"text"},emptyLabel:{kind:"text"}},
resetPreview:true,
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><MentionPrompt label="Ask about an article" placeholder={v.placeholder} emptyLabel={v.emptyLabel} value={v.prompt} suggestions={suggestions} onValueChange={prompt=>set({prompt})} onSubmit={()=>set({submitted:v.prompt})}/><output className="text-sm wrap-anywhere">{v.submitted}</output></div>),
code:v=>({name:"MentionPrompt",props:{label:"Ask about an article",placeholder:v.placeholder,emptyLabel:v.emptyLabel,value:v.prompt,suggestions:{expression:"suggestions"},onValueChange:{expression:"setPrompt"},onSubmit:{expression:"submit"}}})
});
