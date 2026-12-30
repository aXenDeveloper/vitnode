import { Coachmark } from "@vitnode/core/components/ui/coachmark";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{title:string;description:string}

export default definePlayground<Values>({
initial:{title:"Profile visibility",description:"Anyone with the link can see your public bio."},
controls:{title:{kind:"text"},description:{kind:"text"}},
resetPreview:true,
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><div className="flex items-center gap-2">Public profile<Coachmark {...v} triggerLabel="Who can see my profile?" closeLabel="Close profile help"/></div></div>),
code:v=>({name:"Coachmark",props:{...v,triggerLabel:"Who can see my profile?",closeLabel:"Close profile help"}})
});
