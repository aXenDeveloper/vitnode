import {Button} from "kit";
import {fields, publication, fieldGroup, Detail} from "./shared";
export function Forum({info,set,save}){
 const f=fields(info,set);
 return <form className="stack narrow" onSubmit={save}>
 <h1>Ustawienia działu</h1>
 <section className="panel stack"><h2>Ogólne</h2>{f.name}{f.slug}<div className="pair">{f.audience}{f.prefix}</div></section>
 <section className="panel stack"><h2>Publikowanie i moderacja</h2>{f.review}{f.count}{f.close}{info.close&&f.days}</section>
 <div><Button type="submit">Zapisz zmiany</Button></div></form>
}
export function Articles({info,set,save}){
 const f=publication(info,set),{line}=fieldGroup(info,set);
 return <form className="stack narrow" onSubmit={save}>
 <h1>Edytuj artykuł</h1>
 <section className="panel stack">{line("title","Tytuł")}
 <label className="control">Treść<textarea aria-label="Treść" rows={10} value={info.body} onChange={e=>set({...info,body:e.target.value})}/></label>
 </section>
 <section className="panel stack"><h2>Ustawienia publikacji</h2><div className="pair">{f.access}{f.category}</div>{f.tags}{f.slug}{f.excerpt}</section>
 <div><Button type="submit">Zapisz szkic</Button></div></form>
}
export function Queue({items,selected,select,resolve}){
 return <div className="stack narrow"><h1>Zgłoszenia</h1>
 {selected?<section className="panel stack"><div><Button variant="ghost" onClick={()=>select(null)}>← Wszystkie zgłoszenia</Button></div><Detail item={selected} resolve={resolve}/></section>:
 <div className="panel list">{items.map(item=><div key={item[0]} className="report"><div><strong>{item[0]}</strong><div className="muted">{item[1]} · @{item[2]} · {item[3]}</div></div><Button variant="outline" aria-label={"Otwórz "+item[0]} onClick={()=>select(item)}>Otwórz</Button></div>)}</div>}
 </div>
}
