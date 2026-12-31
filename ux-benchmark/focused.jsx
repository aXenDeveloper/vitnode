import {Button} from "kit";
import {useState} from "react";
import {fields, publication, Detail} from "./shared";
const heading=(name,action)=><header className="savebar"><h1>{name}</h1><Button type="submit">{action}</Button></header>;
export function Forum({info,set,save}){
 const f=fields(info,set);
 return <form className="narrow focused" onSubmit={save}>
 {heading("Ustawienia działu","Zapisz zmiany")}
 <section><h2>Dział</h2>{f.name}{f.slug}{f.audience}</section>
 <section><h2>Tworzenie tematów</h2>{f.prefix}{f.review}</section>
 <section><h2>Aktywność</h2>{f.close}{info.close&&f.days}{f.count}</section>
 </form>
}
export function Articles({info,set,save}){
 const [expanded,toggle]=useState(false);
 const f=publication(info,set);
 return <form className="writer" onSubmit={save}>
 <header className="savebar"><Button variant="ghost" aria-expanded={expanded} onClick={()=>toggle(!expanded)} type="button">Ustawienia</Button><div className="flex items-center gap-3">{f.access}<Button type="submit">Zapisz szkic</Button></div></header>
 <div className={"writing "+(expanded?"open":"")}>
 <article><textarea aria-label="Tytuł" required rows={2} className="title" value={info.title} onChange={e=>set({...info,title:e.target.value})}/>
 <textarea required aria-label="Treść" rows={13} className="body" value={info.body} onChange={e=>set({...info,body:e.target.value})}/></article>
 {expanded&&<aside className="stack"><h2>Publikacja</h2>{f.category}{f.tags}{f.slug}{f.excerpt}</aside>}</div>
 </form>
}
export function Queue({items,selected,select,resolve}){
 const [mobileList,showList]=useState(false);
 const current=selected||items[0];
 return <div className="stack"><h1>Zgłoszenia</h1>
 <div className={"split "+(mobileList?"showlist":"")}>
 <div className="tickets">{items.map(item=><button type="button" className="ticket" key={item[0]} aria-current={current===item} onClick={()=>{select(item);showList(false)}}>
 <span className="flex justify-between gap-2"><strong>{item[0]}</strong><span className="muted">{item[3]}</span></span><span className="muted">{item[1]} · @{item[2]}</span></button>)}</div>
 <div className="reading"><button type="button" className="mobilelink" onClick={()=>showList(true)}>← Wszystkie zgłoszenia</button><Detail key={current[0]} item={current} resolve={resolve}/></div>
 </div></div>
}
