import {HeroTool, Section, Faq, Points} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import type {NativeRouteProps} from './registry';
import {uiStringsFor} from '@/lib/ui-strings';
import {Board} from './Board';
export default function Home(props:NativeRouteProps){
 const {config,content}=props, ui=uiStringsFor(config.language);
 return <><SiteHeader {...props}/><main id="main">
 <HeroTool title={content.h1} intro={content.heroText}><Board ui={ui}/></HeroTool>
 {content.sections.map((s,i)=> <div key={s.id}>
 {i===content.sections.length-1 && content.faq?.length ? <Section title={ui.faq}><Faq items={content.faq}/></Section>:null}
 <Section title={s.title} id={s.id}><p>{s.body}</p>{s.items&&<Points items={s.items}/>}{s.steps&&<Points items={s.steps} ordered/>}{i===content.sections.length-1&&<a href="#board" className="return">{ui.start}</a>}</Section></div>)}
 </main><SiteFooter {...props}/></>
}
