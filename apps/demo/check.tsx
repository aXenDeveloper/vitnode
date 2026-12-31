import React from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import en from "../../plugins/forum/src/locales/en.json";
import { PollEditor } from "../../plugins/forum/src/pages/poll/poll-editor";
import { PollPreview } from "../../plugins/forum/src/pages/poll/poll-preview";
import "./src/styles.css";
const start = {
  title:"Plan our next tasting",
  description:"Pick the coffees and tell us when you can make it.",
  question:"What should we taste at the next meetup?",
  mode:"multiple", maxChoices:2, allowVoteChange:true, hasDeadline:false, closesAt:"", results:"after_vote",
  options:["Ethiopian natural","Kenyan washed","Colombian honey"].map((label,i)=>({label,key:"c"+i})),
  additionalQuestions:[{
    key:"day", question:"Which day works best for you?", mode:"single", maxChoices:1, optional:true,
    options:["Saturday","Sunday","Either day"].map((label,i)=>({label,key:"d"+i}))
  }]
};
function Screen(){
 const [draft,setDraft] = React.useState(start);
 return <IntlProvider locale="en" messages={en} timeZone="UTC"><main className="mx-auto my-6 max-w-3xl px-4">
 {location.search === "?edit" ? <PollEditor value={draft} onChange={setDraft}/> : <PollPreview draft={draft}/>}
 </main></IntlProvider>
}
createRoot(document.getElementById("root")).render(<Screen/>);
