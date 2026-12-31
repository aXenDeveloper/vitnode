import {Showcase} from './extra.jsx'
import React from "react"
import {createRoot} from "react-dom/client"
import {IntlProvider} from 'use-intl'
import {EditorConfigProvider} from './src/components/editor-provider'
import {TooltipProvider} from './src/components/ui/tooltip'
import {TipTapToolbar} from './src/components/tiptap/toolbar/tiptap-toolbar'
import {createTipTapExtensions} from './src/components/tiptap/extension'
import {Editor,EditorContent} from '@tiptap/react'
import {RichTextContent} from './src/components/rich-text/rich-text-content'
import messages from './src/locales/en.json'
import '../../apps/demo/src/styles.css'
const stage=Number(import.meta.env.VITE_STAGE)
const ratio={id:'coffee.ratio',action:({editor})=><button type="button" className="rounded px-2 py-1 text-sm hover:text-foreground" onClick={()=>editor.chain().focus().insertContent('18 g / 300 ml').run()}>18 g / 300 ml</button>}
const attrs={author:'Maja',source:'/forum/topic#comment-42',quotedAt:'2026-12-10T12:30:00Z'}
const paragraph=(text,marks=[])=>({type:'paragraph',content:[{type:'text',text,marks}]})
const content={type:'doc',content:{
2:[paragraph('My recipe for a balanced cup')],
3:[{type:'heading',attrs:{level:5},content:[{type:'text',text:'Water chemistry'}]},{type:'paragraph',content:[{type:'text',text:'H'},{type:'text',text:'2',marks:[{type:'subscript'}]},{type:'text',text:'O  ·  25 m'},{type:'text',text:'2',marks:[{type:'superscript'}]},{type:'text',text:'  ·  '},{type:'text',text:'TDS',marks:[{type:'abbreviation',attrs:{title:'Total dissolved solids'}}]}]}],
4:[paragraph('VitNode repository',[{type:'link',attrs:{href:'https://github.com/aXenDeveloper/vitnode',presentation:'card'}}]),paragraph('Watch the demonstration',[{type:'link',attrs:{href:'https://vimeo.com/125',presentation:'embed'}}])],
5:[{type:'blockquote',attrs,content:[paragraph('Grind a little coarser for a sweeter cup.')]},paragraph('That worked with my brewer.'),{type:'blockquote',attrs,content:[1,2,3,4].map(i=>paragraph('Pour '+i))}],
6:[paragraph('The morning brew')],
7:[paragraph('A quick reply')]
}[stage]}
const editor=new Editor({extensions:createTipTapExtensions(),content})
const view=<IntlProvider messages={messages} locale="en"><TooltipProvider><EditorConfigProvider config={{contributions:[ratio]}}>
<main data-shot className="mx-auto max-w-5xl p-6">
{[6,7].includes(stage)?<Showcase/>:[2,3].includes(stage)?<section className="rounded-lg ring-1 ring-border"><TipTapToolbar editor={editor}/><div className="p-5"><EditorContent editor={editor}/></div></section>:<RichTextContent content={content} zoomImages={false}/>}
</main></EditorConfigProvider></TooltipProvider></IntlProvider>
createRoot(document.getElementById('root')).render(view)