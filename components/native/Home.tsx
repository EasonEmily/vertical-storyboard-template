import {inline,point} from './Copy';
import {HeroTool, Section, Faq, Points} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import type {NativeRouteProps} from './registry';
import {uiStringsFor} from '@/lib/ui-strings';
import {Board} from './Board';
function practiceEntry(body:string){
 const match=body.match(/\[([^\]]+)\]\((\/(?:2-frame-vertical-storyboard-template|3-frame-vertical-storyboard-template)\/)\)/);
 return match?<p><a className="return" href={match[2]}>{match[1]}</a></p>:null;
}
export default function Home(props:NativeRouteProps){
 const {config,content}=props, ui=uiStringsFor(config.language);
 return <><SiteHeader {...props}/><main id="main">
 <HeroTool id="storyboard-tool" title={content.h1} intro={inline(content.heroText)}>
  <p className="mb-3 text-center text-balance">Choose a frame count and add notes for each shot.</p>
  <Board ui={ui} notesFirst/>
 </HeroTool>
 {content.sections.map((s,i)=> <div key={s.id}>
 {i===content.sections.length-1 && content.faq?.length ? <Section title={ui.faq}><Faq items={content.faq.map(q=>({...q,answer:inline(q.answer)}))}/></Section>:null}
 <Section title={s.title} id={s.id}><p>{inline(s.body)}</p>{practiceEntry(s.body)}{s.id==='board-or-shot-list'&&<p>When one story jumps between two places, <a href="/printable-storyboard-template/">shoot together by location, then restore the story by shot number</a>.</p>}{s.id==='two-frame-shot-pair'&&<p>When turning a horizontal reference photo vertical, <a href="/9-16-storyboard-template/">judge whether action on the left and the right can share one 9:16 frame</a>.</p>}{s.items&&<Points items={s.items.map(point)}/>}{s.steps&&<Points items={s.steps.map(point)} ordered/>}{i===content.sections.length-1&&<a href="#board" className="return">{ui.start}</a>}</Section></div>)}
 </main><SiteFooter {...props}/></>
}
