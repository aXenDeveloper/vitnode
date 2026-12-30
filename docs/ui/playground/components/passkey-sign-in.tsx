import { PasskeySignIn } from "@vitnode/core/components/ui/passkey-sign-in";

import {definePlayground} from "../shell";

interface Values extends Record<string,unknown>{isSupported:boolean;label:string;unsupportedHint:string;tried:boolean}

export default definePlayground<Values>({
initial:{isSupported:true,label:"Try the passkey button",unsupportedHint:"Use your password on this device.",tried:false},
controls:{isSupported:{kind:"boolean"},label:{kind:"text"},unsupportedHint:{kind:"text"}},
render:(v,set)=>(<div className="flex w-full min-w-0 flex-col gap-3 wrap-anywhere"><PasskeySignIn isSupported={v.isSupported} label={v.label} unsupportedHint={v.unsupportedHint} onSignIn={async()=>set({tried:true})}/><output>{v.isSupported&&v.tried?"Preview only. No sign-in request was sent.":null}</output></div>),
code:v=>({name:"PasskeySignIn",props:{isSupported:{expression:String(v.isSupported)},label:v.label,unsupportedHint:v.unsupportedHint,onSignIn:{expression:"signIn"}}})
});
