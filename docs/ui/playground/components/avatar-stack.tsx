import { AvatarStack } from "@vitnode/core/components/ui/avatar-stack";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{slots:number}

const authors=["Ada","Sam","Jo"].map((name,i)=>({name,nameCode:name.toLowerCase(),id:name,avatarColor:["156580","845699","277655"][i]??"156580"}))

export default definePlayground<Values>({
initial:{slots:2},
controls:{slots:{kind:"number",min:1,max:6,step:1}},
render:(v)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><AvatarStack slots={v.slots} users={authors} overflowLabel={count=>"Additional authors: "+count}/></div>),
code:v=>({name:"AvatarStack",props:{slots:v.slots,users:{expression:"authors"},overflowLabel:{expression:"count => 'Additional authors: ' + count"}}})
});
