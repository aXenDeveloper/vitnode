import { Poll } from "@vitnode/core/components/ui/poll";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{maxChoices:number;disabled:boolean;choices:number[]}

const options=["Forms","Testing","Themes"].map((label,i)=>({id:i+1,label}))
const labels={votes:(count:number)=>count+" votes",yourChoice:"Your choice"}

export default definePlayground<Values>({
initial:{maxChoices:2,disabled:false,choices:[]},
controls:{maxChoices:{kind:"number",min:1,max:3,step:1},disabled:{kind:"boolean"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><Poll aria-label="Which topics should we cover?" options={options} labels={labels} value={v.choices.slice(0,v.maxChoices)} maxChoices={v.maxChoices} disabled={v.disabled} onValueChange={choices=>set({choices})}/><output>{Math.min(v.choices.length,v.maxChoices)} of {v.maxChoices} selected</output></div>),
code:v=>({name:"Poll",props:{"aria-label":"Which topics should we cover?",options:{expression:"options"},labels:{expression:"labels"},value:{expression:JSON.stringify(v.choices.slice(0,v.maxChoices))},maxChoices:v.maxChoices,disabled:v.disabled,onValueChange:{expression:"setChoices"}}})
});
