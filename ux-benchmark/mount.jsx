import {createRoot} from "react-dom/client";
import {useState} from "react";
import {Provider} from "kit";
import {Forum,Articles,Queue} from "layout";
import {sample,draft,reports} from "./data";
const screen=location.hash.slice(1);
function App(){
 const [info,set]=useState(screen==="forum"?sample:draft);
 const [items,setItems]=useState(reports);
 const [selected,select]=useState(null);
 const [status,notify]=useState("");
 const save=e=>{
  e.preventDefault();
  const data=screen==="forum"?{...info,days:info.close?Number(info.days):null}:info;
  sessionStorage.setItem(screen,JSON.stringify(data));notify(screen==="forum"?"Zapisano ustawienia":"Zapisano szkic")
 };
 const resolve=action=>{
  const target=selected||items[0];
  sessionStorage.setItem(target[0],action);setItems(items.filter(x=>x!==target));select(null);
  notify(action==="hidden"?"Ukryto odpowiedź":"Oddalono zgłoszenie")
 };
 return <Provider><nav><strong>Przystań</strong><span>/</span>{{forum:"Forum",queue:"Moderacja",article:"Redakcja"}[screen]}<span>/</span>{{forum:"Pomoc techniczna",queue:"Zgłoszenia",article:"Szkice"}[screen]}</nav>
 <main>{screen==="forum"?<Forum {...{info,set,save}}/>:screen==="article"?<Articles {...{info,set,save}}/>:items.length?<Queue {...{items,selected,select,resolve}}/>:<h1>Brak zgłoszeń</h1>}
 {status&&<output role="status">{status}</output>}</main></Provider>
}
createRoot(document.getElementById("root")).render(<App/>);
