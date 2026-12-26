import React from "react"
import {createRoot} from "react-dom/client"
import {IntlProvider} from "use-intl"
import {QueryClient,QueryClientProvider} from "@tanstack/react-query"
import {Tooltip} from "@base-ui/react/tooltip"
import {FilesWorkspace} from "./src/components/media/finder"
import {MediaPicker} from "./src/components/media/picker"
import {MyFilesTableContent} from "./src/views/files/my-files-table-content"
import {DataTableNavigationProvider} from "./src/components/table/navigation"
import {PageTitle} from "./src/components/ui/page-title"
import messages from "./src/locales/en.json"
import {rows} from "./fetcher"
const search=new URLSearchParams(location.search);
if(search.has("dark"))document.documentElement.classList.add("dark")
const client=new QueryClient()
const records=<DataTableNavigationProvider value={{navigate:()=>{},searchParams:search}}>
<MyFilesTableContent data={{edges:rows,pageInfo:{count:15,totalPages:1,currentPage:1,totalCount:15,pageSize:15}}} onDeleteFile={()=>{}} onDeleteFiles={()=>{}}/>
</DataTableNavigationProvider>
function App(){
 const [pick,setPick]=React.useState(search.has("pick"))
 return <IntlProvider locale="en" messages={messages} timeZone="UTC"><QueryClientProvider client={client}><Tooltip.Provider>
 {search.has("pick")?<MediaPicker multiple open={pick} onOpenChange={setPick} onSelect={files=>console.log("Selected",files.length)} allowedMimeTypes={["image/jpeg","image/webp","image/png"]}/>:<div className="container mx-auto flex flex-col gap-6 p-4">
 <PageTitle desc="Files you’ve uploaded to your account." h1="My files"/>
 {search.has("before")?records:<FilesWorkspace admin={search.has('admin')}>{records}</FilesWorkspace>}</div>}
 </Tooltip.Provider></QueryClientProvider></IntlProvider>
}
createRoot(document.getElementById("root")).render(<App/>)