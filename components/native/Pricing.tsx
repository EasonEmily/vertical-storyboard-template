import {Section,Plans,Faq} from '@/components/Layout';
import {SiteHeader,SiteFooter} from '@/components/site/SiteChrome';
import type {NativeRouteProps} from './registry';
import {uiStringsFor} from '@/lib/ui-strings';
import {inline} from './Copy';
export default function Pricing(props:NativeRouteProps){
 const {content,config}=props,ui=uiStringsFor(config.language);
 const action=content.ctas?.[0];
 return <><SiteHeader {...props}/><main id="main" className="inner pricing">
 <Section level={1} band title={content.h1}><p>{inline(content.heroText)}</p></Section>
 {content.sections.map(s=><Section key={s.id} title={s.title} id={s.id}>
 <p>{inline(s.body)}</p>
 {s.items&&<Plans>{s.items.map(item=>{
 const pieces=item.body.split(/(\$\d+)/);
 return <article className="tier" key={item.title}><h3>{item.title}</h3>
 <p>{pieces[0]}<strong>{pieces[1]}</strong>{pieces.slice(2).join('')}</p>
 {pieces[1]==='$0'&&action&&<a className="return" href={action.href}>{action.label}</a>}</article>
 })}</Plans>}
 {s.table&&<div className="ss-scroll"><table><thead><tr>{s.table.columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{s.table.rows.map((r,i)=><tr key={i}>{r.cells.map((c,j)=>j?<td key={j}>{c}</td>:<th key={j} scope="row">{c}</th>)}</tr>)}</tbody></table></div>}
 </Section>)}
 <Section title={ui.faq}><Faq items={(content.faq??[]).map(q=>({...q,answer:inline(q.answer)}))}/></Section>
 </main><SiteFooter {...props}/></>
}
