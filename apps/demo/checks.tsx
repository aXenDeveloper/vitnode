import React from "react"
import {createRoot} from "react-dom/client"
import {IntlProvider} from "use-intl"
import messages from "../../plugins/forum/src/locales/en.json"
import {PassageComposer} from "../../plugins/forum/src/pages/passage-composer"
import {TopicPassage} from "../../plugins/forum/src/pages/topic-passage"
import "./src/styles.css"
function Sample(){
const [draft, setDraft] = React.useState({text:"This week’s tasting challenge is to brew one coffee at two temperatures. Share the sweeter cup in Introductions.",rule:{kind:'member'}})
const ref=React.useRef(null)
return <IntlProvider locale="en" messages={{...messages,core:{global:{textarea:{collapse:"Collapse",expand:"Expand"},button:{loading:"Loading"}}}}}>
<main className="mx-auto max-w-2xl p-4">
<div className="mb-4 text-xl font-semibold">Welcome to the community - start here</div>
<PassageComposer draft={draft} editorRef={ref} onChange={setDraft} userId={42}/>
<TopicPassage topicId={1}/>
</main>
</IntlProvider>}
createRoot(document.querySelector("main")).render(<Sample/>)