import {Button, Input, Toggle} from "kit";
import {useId} from "react";
export function Picker({label,value,options,change}) {
 return <label className="control"><span>{label}</span>
 <select aria-label={label} value={value} onChange={e=>change(e.target.value)}>{options.map(x=><option key={x}>{x}</option>)}</select></label>
}
export function Line({label,value,change}){
 const id=useId();
 return <div className="control"><label htmlFor={id}>{label}</label><Input required id={id} value={value} onChange={e=>change(e.target.value)} /></div>
}
export function Flag({label,value,change}){
 const id=useId();
 return <div className="flag"><label htmlFor={id}>{label}</label><Toggle checked={value} onCheckedChange={change} id={id} aria-label={label}/></div>
}
export function fieldGroup(data,update){
 const props=k=>({value:data[k],change:value=>update(prev=>({...prev,[k]:value}))});
 const line=(k,label)=><Line label={label} {...props(k)} />;
 const flag=(k,label)=><Flag label={label} {...props(k)} />;
 const pick=(k,label,options)=><Picker label={label} options={options} {...props(k)} />;
 return {line,flag,pick};
}
export function Detail({item,resolve}){
 return <div className="grid gap-5">
 <header><span className="muted">{item[1]} · {item[3]}</span><h2 className="mt-1 text-lg">{item[0]}</h2></header>
 <div><div className="muted">Treść tematu</div><p>{item[5]}</p></div>
 <div className="quote"><strong>Odpowiedź @{item[2]}</strong><p>{item[4]}</p></div>
 <div><div className="muted">Uzasadnienie zgłoszenia</div><p>{item[6]}</p></div>
 <div className="flex flex-wrap gap-3"><Button onClick={()=>resolve("hidden")}>Ukryj odpowiedź</Button><Button variant="outline" onClick={()=>resolve("dismissed")}>Oddal zgłoszenie</Button></div></div>
}
export function fields(info,set){
 const {line,pick,flag}=fieldGroup(info,set);
 return {name:line("name","Nazwa działu"),slug:line("slug","Adres URL"),prefix:pick("prefix","Prefiks tematu",["Opcjonalny","Wymagany","Wyłączony"]),audience:pick("audience","Kto może czytać",["Wszyscy","Zalogowani","Moderatorzy"]),count:flag("count","Wliczaj posty do statystyk profilu"),review:flag("review","Zatwierdzaj nowe tematy"),close:flag("close","Zamykaj nieaktywne tematy"),days:pick("days","Dni od ostatniej odpowiedzi",[7,30,90,365])}
}
export function publication(info,set){
 const {line,pick}=fieldGroup(info,set);
 return {category: pick("category","Kategoria",["Reportaże","Poradniki","Aktualności"]), access:pick("access","Widoczność",["Wszyscy","Zalogowani","Redakcja"]), tags:line("tags","Tagi"), slug:line("slug","Adres URL"),excerpt:line("excerpt","Zajawka")};
}
